<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<ConfigSection
		title="Unidades y ventanillas"
		subtitle="Cada unidad tiene su color, su horario y sus propias ventanillas. Una unidad marcada como sector se cuenta aparte en Estadísticas."
		newLabel="Nueva unidad"
		:editing="editing"
		:sidebarName="sidebarName"
		:sidebarSubname="form.id === null ? 'Completa el formulario' : 'Editar unidad'"
		:sidebarKey="form.id ?? 'new'"
		@new="startNew"
		@close="closeForm">
		<template #list>
			<ListNotice plural="unidades" :failed="loadFailed" :empty="loaded && !servicios.length" />
			<div class="totem-tiles">
				<article
					v-for="servicio in servicios"
					:key="servicio.id"
					class="totem-tile"
					:class="{ 'totem-tile--selected': editing && servicio.id === form.id }"
					:aria-labelledby="`totem-unidad-${servicio.id}`">
					<header :style="{ background: servicio.color, color: readableOn(servicio.color) }">
						<h3 :id="`totem-unidad-${servicio.id}`">
							{{ servicio.name }}
						</h3>
						<span>{{ servicio.prefix }}</span>
					</header>
					<dl>
						<dt>Horario</dt>
						<dd>{{ servicio.opens }} a {{ servicio.closes }}</dd>
						<dt>Cupo diario</dt>
						<dd>{{ servicio.dailyQuota ?? 'Sin límite' }}</dd>
						<dt>Estado</dt>
						<dd :class="{ 'totem-tile__good': servicio.active }">
							{{ servicio.active ? 'Activa' : 'Inactiva' }}
						</dd>
						<template v-if="servicio.isSector">
							<dt>Tipo</dt>
							<dd>Sector</dd>
						</template>
					</dl>
					<ul class="totem-boxes">
						<li v-for="box in boxesOf(servicio.id)" :key="box.id">
							{{ box.name }}
							<small v-if="box.servicioIds.length > 1">También {{ helpedBy(box) }}</small>
						</li>
					</ul>
					<NcNoteCard v-if="addFailure.servicioId === servicio.id" type="error">
						{{ addFailure.reason }}
					</NcNoteCard>
					<footer>
						<NcButton
							:aria-label="`Editar ${servicio.name}`"
							:aria-pressed="String(editing && servicio.id === form.id)"
							@click="pick(servicio)">
							<template #icon>
								<Pencil :size="20" />
							</template>
							Editar
						</NcButton>
						<NcButton
							variant="tertiary"
							:disabled="adding.includes(servicio.id)"
							:aria-label="`Agregar ventanilla a ${servicio.name}`"
							@click="addBox(servicio)">
							<template #icon>
								<Spinner v-if="adding.includes(servicio.id)" label="" inButton />
								<Plus v-else :size="20" />
							</template>
							Ventanilla
						</NcButton>
					</footer>
				</article>
			</div>
		</template>

		<template #form>
			<form class="totem-form" @submit.prevent="save">
				<div class="totem-preview" inert>
					<ServicioCard :servicio="card" :count="4" />
				</div>
				<NcTextField v-model="form.name" label="Nombre" maxlength="60" />
				<div class="totem-row">
					<NcTextField
						v-model="form.prefix"
						class="totem-upper"
						label="Prefijo"
						maxlength="4" />
					<NcTextField
						v-model="form.dailyQuota"
						type="number"
						label="Cupo diario"
						placeholder="Sin límite" />
				</div>
				<fieldset class="totem-fieldset">
					<legend>Color</legend>
					<div class="totem-colors">
						<input
							v-for="{ hex, name } in COLORS"
							:key="hex"
							v-model="form.color"
							type="radio"
							name="color"
							class="totem-swatch"
							:value="hex"
							:aria-label="name"
							:title="name"
							:style="{ background: hex }">
					</div>
					<label class="totem-color">
						<input v-model="form.color" type="color" class="totem-input totem-input--color">
						<span>Otro color</span>
					</label>
					<span v-if="legible" role="status" class="totem-ratio totem-ratio--good">{{ contrastText }}</span>
					<span v-else role="alert" class="totem-ratio totem-ratio--bad">{{ contrastText }}. Elige un color más oscuro o más claro.</span>
				</fieldset>
				<div class="totem-row">
					<label class="totem-label">
						<span>Abre</span>
						<input v-model="form.opens" type="time" class="totem-input">
					</label>
					<label class="totem-label">
						<span>Cierra</span>
						<input v-model="form.closes" type="time" class="totem-input">
					</label>
				</div>
				<NcCheckboxRadioSwitch v-model="form.active" type="switch">
					Activa
				</NcCheckboxRadioSwitch>
				<NcCheckboxRadioSwitch v-model="form.isSector">
					Es un sector
				</NcCheckboxRadioSwitch>
				<h3 class="totem-form__title">
					Ventanillas
				</h3>
				<div
					v-for="box in form.boxes"
					:key="box.key"
					class="totem-form__part"
					role="group"
					:aria-label="savedName(box)">
					<NcTextField v-model="box.name" label="Nombre de la ventanilla" maxlength="14" />
					<ServicioChecks
						v-if="others.length"
						v-model="box.helps"
						legend="También atiende"
						:servicios="others"
						@update:modelValue="box.own = $event.includes(box.own) ? box.own : null" />
					<label v-if="box.helps.length" class="totem-label">
						<span>Pertenece a</span>
						<select v-model="box.own" class="totem-input">
							<option :value="null">
								{{ sidebarName }}
							</option>
							<option v-for="servicio in others.filter(({ id }) => box.helps.includes(id))" :key="servicio.id" :value="servicio.id">
								{{ servicio.name }}
							</option>
						</select>
					</label>
					<ConfirmDelete
						label="Eliminar ventanilla"
						:question="`¿Eliminar ${savedName(box)}?`"
						@confirm="removeBox(box)" />
				</div>
				<NcButton @click="proposeBox">
					<template #icon>
						<Plus :size="20" />
					</template>
					Agregar ventanilla
				</NcButton>
				<div class="totem-form__foot">
					<FormOutcome :error="error" :notice="notice" />
					<SaveButton label="Guardar unidad" :saving="saving" :saved="isSaved" />
				</div>
			</form>
		</template>
	</ConfigSection>
</template>

<script>
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import Pencil from 'vue-material-design-icons/Pencil.vue'
import Plus from 'vue-material-design-icons/Plus.vue'
import ServicioCard from '../totem/ServicioCard.vue'
import ConfigSection from './ConfigSection.vue'
import ConfirmDelete from './ConfirmDelete.vue'
import FormOutcome from './FormOutcome.vue'
import ListNotice from './ListNotice.vue'
import SaveButton from './SaveButton.vue'
import ServicioChecks from './ServicioChecks.vue'
import { admin, messageFrom, warnError } from '../api.js'
import { Spinner } from '../aps/spinner.js'
import { COLORS, contrastRatio, hasLegibleText, readableOn } from '../lib/color.js'
import { isGone, reasonFor } from './reason.js'
import withSaving from './withSaving.js'

const blankForm = () => ({ id: null, name: '', prefix: '', dailyQuota: '', opens: '08:00', closes: '17:00', color: COLORS[0].hex, active: true, isSector: false, boxes: [] })

let drafts = 0
/**
 * A box as the form holds it: `helps` are the servicios after its own, `own` is the one of them it is given to (null:
 * it stays in the open one), `key` names it until it has an id.
 *
 * @param box
 */
const boxForm = ({ id, name, servicioIds }) => ({ key: id ?? `new-${++drafts}`, id, name, own: null, helps: servicioIds.slice(1) })

/**
 * "Ventanilla" and the lowest number no name of `boxes` holds.
 *
 * @param boxes
 */
function nextName(boxes) {
	const held = boxes.flatMap(({ name }) => name.match(/\b\d+\b/g) ?? []).map(Number)
	let number = 1
	while (held.includes(number)) {
		number++
	}
	return `Ventanilla ${number}`
}

export default {
	name: 'ServiciosView',
	components: { ConfigSection, ConfirmDelete, FormOutcome, ListNotice, NcButton, NcCheckboxRadioSwitch, NcNoteCard, NcTextField, Pencil, Plus, SaveButton, ServicioCard, ServicioChecks, Spinner },
	mixins: [withSaving],
	data() {
		return {
			COLORS,
			servicios: [],
			boxes: [],
			form: blankForm(),
			editing: false,
			loaded: false,
			loadFailed: false,
			/** The ids of the servicios whose «+ Ventanilla» has no answer yet, and why the last one failed. */
			adding: [],
			addFailure: {},
		}
	},

	computed: {
		/** The name the unidad has on the server, so the title does not follow what is half-typed. */
		sidebarName() {
			return this.form.id === null ? 'Nueva unidad' : (this.servicios.find((s) => s.id === this.form.id)?.name ?? this.form.name)
		},

		/** The servicios a ventanilla of the open one may help. */
		others() {
			return this.servicios.filter((servicio) => servicio.id !== this.form.id)
		},

		/** The open form as the totem will list it; open whatever the hour, so its color shows. */
		card() {
			return { ...this.form, prefix: this.form.prefix.toUpperCase(), isOpen: true, waiting: 0 }
		},

		legible() {
			return hasLegibleText(this.form.color)
		},

		contrastText() {
			const best = contrastRatio(this.form.color, readableOn(this.form.color))
			return `Contraste ${best.toFixed(1).replace('.', ',')}:1`
		},
	},

	async created() {
		await this.load()
	},

	methods: {
		readableOn,
		/**
		 * The boxes that belong to a servicio: the first of their servicioIds.
		 *
		 * @param servicioId
		 */
		boxesOf(servicioId) {
			return this.boxes.filter((box) => box.servicioIds[0] === servicioId)
		},

		helpedBy(box) {
			return this.servicios.filter((servicio) => box.servicioIds.indexOf(servicio.id) > 0).map((servicio) => servicio.name).join(', ')
		},

		/**
		 * The name the box has on the server: neither its group nor the question follows what is half-typed.
		 *
		 * @param box
		 */
		savedName(box) {
			return this.boxes.find(({ id }) => id === box.id)?.name ?? box.name
		},

		formOf(servicio) {
			return { ...servicio, dailyQuota: servicio.dailyQuota ?? '', boxes: this.boxesOf(servicio.id).map(boxForm) }
		},

		pick(servicio) {
			this.form = this.formOf(servicio)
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
			const form = this.form
			const { boxes, dailyQuota, ...servicio } = form
			const sentences = { gone: 'Esta unidad ya no existe.', fallback: 'No se pudo guardar la unidad.' }
			return this.saveForm('servicios', { ...servicio, dailyQuota: dailyQuota === '' ? null : Number(dailyQuota) }, sentences, async ({ id }) => {
				// What is stored keeps its id in the form: after a refusal, saving again does not create it twice.
				form.id = id
				for (const box of boxes) {
					// Deleted in the form since the save began.
					if (!form.boxes.includes(box)) {
						continue
					}
					const servicioIds = [...new Set([box.own ?? id, id, ...box.helps])]
					const stored = this.boxes.find((candidate) => candidate.id === box.id)
					if (stored?.name === box.name && String(stored.servicioIds) === String(servicioIds)) {
						continue
					}
					// From here a failure is this ventanilla's.
					sentences.gone = `${this.savedName(box)} ya no existe.`
					sentences.fallback = `No se pudo guardar ${this.savedName(box)}.`
					// Each unidad can have its «Ventanilla 1».
					sentences.record = `«${this.savedName(box)}» de «${servicio.name}»`
					const saved = await admin.boxes.save(box.id, { name: box.name, servicioIds })
					box.id = saved.id
					this.putInList('boxes', saved)
				}
			})
		},

		/** «Agregar ventanilla» in the editor: nothing is stored until the unidad is saved. */
		proposeBox() {
			this.form.boxes.push(boxForm({ id: null, name: nextName(this.form.boxes), servicioIds: [] }))
		},

		/**
		 * «+ Ventanilla» in the list: stored at once, and shown in the editor when its servicio is open there.
		 *
		 * @param servicio
		 * @param servicio.id
		 */
		async addBox({ id }) {
			// The disabled button stops a second press only once the page has redrawn.
			if (this.adding.includes(id)) {
				return
			}
			this.adding.push(id)
			this.addFailure = {}
			// A closed editor leaves its form in place.
			const proposed = this.editing && this.form.id === id ? this.form.boxes : []
			try {
				const stored = await admin.boxes.save(null, { name: nextName([...this.boxesOf(id), ...proposed]), servicioIds: [id] })
				this.putInList('boxes', stored)
				if (this.form.id === id) {
					this.form.boxes.push(boxForm(stored))
				}
			} catch (error) {
				this.addFailure = { servicioId: id, reason: await messageFrom(error, 'No se pudo agregar la ventanilla.') }
				if (error.response) {
					// Somebody else may have taken the number: the next press needs the list as it is.
					await this.load()
				}
			} finally {
				this.adding = this.adding.filter((servicioId) => servicioId !== id)
			}
		},

		/**
		 * Take a box out of the open form; the server is asked first when it holds it.
		 *
		 * @param box
		 */
		async removeBox(box) {
			const asked = this.form
			const undone = `eliminar «${this.savedName(box)}» de «${this.sidebarName}»`
			const fallback = 'No se pudo eliminar la ventanilla.'
			this.forgetOutcome()
			if (box.id !== null) {
				try {
					await admin.boxes.remove(box.id)
				} catch (error) {
					this.tellFailure(asked, await reasonFor(error, { gone: 'Esta ventanilla ya no existe.', fallback }), fallback, undone)
					if (!isGone(error)) {
						return
					}
				}
				this.boxes = this.boxes.filter(({ id }) => id !== box.id)
			}
			if (this.isOpen(asked)) {
				this.form.boxes = this.form.boxes.filter(({ key }) => key !== box.key)
				this.notice = this.error ? '' : 'Ventanilla eliminada.'
			}
		},

		async load() {
			try {
				[this.servicios, this.boxes] = await Promise.all([admin.servicios.list(), admin.boxes.list()])
				this.loadFailed = false
			} catch (error) {
				warnError('servicios list', error)
				this.loadFailed = true
			}
			this.loaded = true
		},
	},
}
</script>
