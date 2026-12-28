<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<ConfigSection
		title="Tótems"
		subtitle="Lo que ofrece cada equipo táctil ahora mismo."
		newLabel="Nuevo tótem"
		:editing="editing"
		:sidebarName="sidebarName"
		:sidebarSubname="form.id === null ? 'Completa el formulario' : 'Editar tótem'"
		:sidebarKey="form.id ?? 'new'"
		@new="startNew"
		@close="closeForm">
		<template #list>
			<ListNotice
				plural="tótems"
				first="el primero"
				:failed="loadFailed"
				:empty="loaded && !totems.length" />
			<div class="totem-tiles totem-tiles--live">
				<LiveTile
					v-for="totem in totems"
					:key="totem.id"
					upright
					:name="totem.name"
					:url="addressOf(totem)"
					:editing="editing && totem.id === form.id"
					@edit="pick(totem)">
					<template #screen>
						<div class="t-page">
							<div class="screen totem">
								<TotemHome
									:establishment="establishment"
									:clock="clock"
									:servicios="offeredBy(totem)"
									:listed="listed"
									:offline="offline" />
							</div>
						</div>
					</template>
					<template #facts>
						<dt>Ofrece</dt>
						<dd>{{ totem.servicioIds.length ? namesOf(totem.servicioIds) : 'Todas las unidades' }}</dd>
						<dt>Impresora</dt>
						<dd>{{ totem.printerHost ? printerOf(totem) : 'Imprime el navegador' }}</dd>
						<template v-if="totem.printerHost">
							<dt>Última impresión</dt>
							<dd :class="{ 'totem-status--bad': statusOf(totem).bad }">
								{{ statusOf(totem).text }}
							</dd>
						</template>
					</template>
				</LiveTile>
			</div>
		</template>

		<template #form>
			<form class="totem-form" @submit.prevent="save">
				<NcTextField v-model="form.name" label="Nombre" maxlength="32" />
				<ServicioChecks
					v-model="form.servicioIds"
					legend="Unidades que ofrece (ninguna marcada = todas)"
					:servicios="servicios" />
				<div class="totem-row">
					<NcTextField
						v-model="form.printerHost"
						label="Dirección de la impresora"
						placeholder="192.168.1.50" />
					<NcTextField
						v-model="form.printerPort"
						type="number"
						label="Puerto"
						min="9100"
						max="9109" />
				</div>
				<p class="totem-pane__note">
					Una impresora de tickets de 80 mm en la red de la clínica (10.x, 172.16 a 172.31 o 192.168.x). Sin dirección, imprime el navegador del tótem.
				</p>
				<div v-if="saved?.printerHost" class="totem-label">
					<span>Última impresión</span>
					<span :class="{ 'totem-status--bad': status.bad }">{{ status.text }}</span>
				</div>
				<NcButton
					v-if="saved?.printerHost"
					type="button"
					variant="secondary"
					@click="testPrint">
					Probar impresión
				</NcButton>
				<div class="totem-form__foot">
					<FormOutcome :error="error" :notice="notice" />
					<SaveButton label="Guardar tótem" :saving="saving" :saved="isSaved" />
				</div>
				<ConfirmDelete
					v-if="form.id !== null"
					:key="form.id"
					label="Eliminar tótem"
					:question="`¿Eliminar ${sidebarName}?`"
					@confirm="remove" />
			</form>
		</template>
	</ConfigSection>
</template>

<script>
import { loadState } from '@nextcloud/initial-state'
import { generateUrl } from '@nextcloud/router'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import TotemHome from '../totem/TotemHome.vue'
import ConfigSection from './ConfigSection.vue'
import ConfirmDelete from './ConfirmDelete.vue'
import FormOutcome from './FormOutcome.vue'
import ListNotice from './ListNotice.vue'
import LiveTile from './LiveTile.vue'
import SaveButton from './SaveButton.vue'
import ServicioChecks from './ServicioChecks.vue'
import { admin, publicServicios, warnError } from '../api.js'
import { pollInView } from '../lib/pollInView.js'
import { useClock } from '../totem/clock.js'
import { printerStatus } from './printerStatus.js'
import { isGone, reasonFor } from './reason.js'
import withSaving from './withSaving.js'
import withServicios from './withServicios.js'

/** As often as a tótem's own page asks, once for all of them. */
const OFFERED_EVERY = 60000

const blankForm = () => ({ id: null, slug: '', name: '', servicioIds: [], printerHost: '', printerPort: 9100 })

export default {
	name: 'TotemsView',
	components: { ConfigSection, ConfirmDelete, FormOutcome, ListNotice, LiveTile, NcButton, NcTextField, SaveButton, ServicioChecks, TotemHome },
	mixins: [withSaving, withServicios],
	setup: () => ({ clock: useClock() }),
	data() {
		return {
			establishment: loadState('totem', 'establishment', ''),
			totems: [],
			/** What the default kiosk is given: every active unidad. */
			offered: [],
			listed: false,
			offline: false,
			form: blankForm(),
			editing: false,
			loaded: false,
			loadFailed: false,
		}
	},

	computed: {
		/** The tótem as the server holds it: what the title, the delete question and the test print follow, not what is half-typed. */
		saved() {
			return this.totems.find((totem) => totem.id === this.form.id)
		},

		sidebarName() {
			return this.form.id === null ? 'Nuevo tótem' : (this.saved?.name ?? this.form.name)
		},

		status() {
			return this.saved ? printerStatus(this.saved) : { text: '–', bad: false }
		},
	},

	async created() {
		this.polling = pollInView({
			load: () => publicServicios(null),
			onData: (list) => {
				this.offered = list
				this.listed = true
				this.offline = false
			},
			onOffline: () => {
				this.offline = true
			},
			every: OFFERED_EVERY,
		})
		await this.load()
	},

	beforeUnmount() {
		this.polling.stop()
	},

	methods: {
		/**
		 * Where a tótem opens.
		 *
		 * @param totem
		 * @param totem.slug
		 */
		addressOf({ slug }) {
			return window.location.origin + generateUrl(`/apps/totem/totem/${slug}`)
		},

		/**
		 * The unidades a tótem gets from the server (TurnoController::servicios): those it lists, or all of them.
		 *
		 * @param totem
		 * @param totem.servicioIds
		 */
		offeredBy({ servicioIds }) {
			return servicioIds.length ? this.offered.filter(({ id }) => servicioIds.includes(id)) : this.offered
		},

		printerOf(totem) {
			return totem.printerPort === 9100 ? totem.printerHost : `${totem.printerHost}:${totem.printerPort}`
		},

		statusOf: printerStatus,
		formOf(totem) {
			return { id: totem.id, slug: totem.slug, name: totem.name, servicioIds: [...totem.servicioIds], printerHost: totem.printerHost ?? '', printerPort: totem.printerPort }
		},

		pick(totem) {
			this.form = this.formOf(totem)
			this.editing = true
			this.forgetOutcome()
		},

		startNew() {
			this.form = blankForm()
			this.editing = true
			this.forgetOutcome()
		},

		closeForm() {
			this.editing = false
			this.forgetOutcome()
		},

		save() {
			const { id, name, servicioIds, printerHost, printerPort } = this.form
			return this.saveForm('totems', { id, name, servicioIds, printerHost, printerPort: Number(printerPort) }, { gone: 'Este tótem ya no existe.', fallback: 'No se pudo guardar el tótem.' })
		},

		async remove() {
			const asked = this.form
			const undone = `eliminar «${this.sidebarName}»`
			const fallback = 'No se pudo eliminar el tótem.'
			this.forgetOutcome()
			try {
				await admin.totems.remove(asked.id)
			} catch (error) {
				this.tellFailure(asked, await reasonFor(error, { gone: 'Este tótem ya no existe.', fallback }), fallback, undone)
				if (isGone(error)) {
					await this.load()
				}
				return
			}
			this.form = blankForm()
			this.notice = 'Tótem eliminado.'
			await this.load()
		},

		/** Print a sample ticket, so the admin sees the printer works before a patient needs it. */
		async testPrint() {
			const asked = this.form
			const undone = `probar la impresión de «${this.sidebarName}»`
			const fallback = 'No se pudo probar la impresión.'
			this.forgetOutcome()
			try {
				const { printed, totem } = await admin.totems.testPrint(asked.id)
				if (printed) {
					this.notice = `Ticket de prueba enviado a ${totem.printerHost}:${totem.printerPort}.`
				} else {
					this.tellFailure(asked, 'No se pudo imprimir: la impresora no respondió. Revisa que esté encendida y conectada a la red.', fallback, undone)
				}
			} catch (error) {
				this.tellFailure(asked, await reasonFor(error, { gone: 'Este tótem ya no existe.', fallback }), fallback, undone)
			}
			await this.load()
		},

		async load() {
			try {
				this.totems = await admin.totems.list()
				this.loadFailed = false
			} catch (error) {
				warnError('totems list', error)
				this.loadFailed = true
			}
			this.loaded = true
		},
	},
}
</script>
