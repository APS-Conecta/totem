<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<ConfigSection
		title="Pantallas"
		subtitle="Lo que muestra cada pantalla de la sala de espera ahora mismo."
		newLabel="Nueva pantalla"
		:editing="editing"
		:sidebarName="sidebarName"
		:sidebarSubname="form.id === null ? 'Completa el formulario' : 'Editar pantalla'"
		:sidebarKey="form.id ?? 'new'"
		@new="startNew"
		@close="closeForm">
		<template #list>
			<ListNotice plural="pantallas" :failed="loadFailed" :empty="loaded && !pantallas.length" />
			<div class="totem-tiles totem-tiles--live">
				<LiveTile
					v-for="pantalla in pantallas"
					:key="pantalla.id"
					:name="pantalla.name"
					:url="addressOf(pantalla)"
					:editing="editing && pantalla.id === form.id"
					@edit="pick(pantalla)">
					<template #screen>
						<PantallaScreen :slug="pantalla.slug" />
					</template>
					<template #facts>
						<dt>Muestra</dt>
						<dd>{{ pantalla.servicioIds.length ? namesOf(pantalla.servicioIds) : 'Todas las unidades' }}</dd>
						<dt>Aviso</dt>
						<dd>Volumen {{ pantalla.volume }} %, {{ VOICE_SUMMARY[pantalla.voice] }}</dd>
					</template>
				</LiveTile>
			</div>
		</template>

		<template #form>
			<form class="totem-form" @submit.prevent="save">
				<NcTextField v-model="form.name" label="Nombre" maxlength="32" />
				<ServicioChecks
					v-model="form.servicioIds"
					legend="Unidades que muestra (ninguna marcada = todas)"
					:servicios="servicios" />
				<label class="totem-label">
					<span>Volumen del aviso: <b>{{ form.volume }} %</b></span>
					<input
						v-model.number="form.volume"
						type="range"
						min="0"
						max="100"
						step="5"
						class="totem-input totem-input--range">
				</label>
				<label class="totem-label">
					<span>Voz del aviso</span>
					<select v-model="form.voice" class="totem-input">
						<option v-for="voice in VOICES" :key="voice.value" :value="voice.value">
							{{ voice.label }}
						</option>
					</select>
				</label>
				<template v-if="form.slug">
					<h3 id="totem-pantalla-sound" class="totem-form__title">
						Sonido desde el encendido
					</h3>
					<p class="totem-pane__note">
						En el equipo del televisor, abre Chrome con este comando: la pantalla ocupa todo y suena sin tocarla.
					</p>
					<code class="totem-address" aria-labelledby="totem-pantalla-sound">{{ command }}</code>
					<CopyButton label="Copiar" :text="command" />
				</template>
				<NcButton type="button" variant="secondary" @click="tryAnnouncement">
					Probar aviso
				</NcButton>
				<div class="totem-form__foot">
					<FormOutcome :error="error" :notice="notice" />
					<SaveButton label="Guardar pantalla" :saving="saving" :saved="isSaved" />
				</div>
				<ConfirmDelete
					v-if="form.id !== null"
					:key="form.id"
					label="Eliminar pantalla"
					:question="`¿Eliminar ${savedName}?`"
					@confirm="remove" />
			</form>
		</template>
	</ConfigSection>
</template>

<script>
import { generateUrl } from '@nextcloud/router'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import ConfigSection from './ConfigSection.vue'
import ConfirmDelete from './ConfirmDelete.vue'
import CopyButton from './CopyButton.vue'
import FormOutcome from './FormOutcome.vue'
import ListNotice from './ListNotice.vue'
import LiveTile from './LiveTile.vue'
import PantallaScreen from './PantallaScreen.vue'
import SaveButton from './SaveButton.vue'
import ServicioChecks from './ServicioChecks.vue'
import { admin, warnError } from '../api.js'
import { testAnnouncement } from '../lib/announce.js'
import { isGone, reasonFor } from './reason.js'
import withSaving from './withSaving.js'
import withServicios from './withServicios.js'

const VOICES = [
	{ value: 'mujer', label: 'Mujer (Claude, México)' },
	{ value: 'hombre', label: 'Hombre (Davefx, España)' },
	{ value: 'off', label: 'Sin voz, solo tonos' },
]
const blankForm = () => ({ id: null, slug: '', name: '', servicioIds: [], volume: 100, voice: 'mujer' })
const VOICE_SUMMARY = { mujer: 'voz de mujer', hombre: 'voz de hombre', off: 'sin voz' }

export default {
	name: 'PantallasView',
	components: { ConfigSection, ConfirmDelete, CopyButton, FormOutcome, ListNotice, LiveTile, NcButton, NcTextField, PantallaScreen, SaveButton, ServicioChecks },
	mixins: [withSaving, withServicios],
	data() {
		return { VOICES, VOICE_SUMMARY, pantallas: [], form: blankForm(), editing: false, loaded: false, loadFailed: false }
	},

	computed: {
		/** The name the pantalla has on the server: the question must not follow what is half-typed. */
		savedName() {
			return this.pantallas.find((pantalla) => pantalla.id === this.form.id)?.name ?? this.form.name
		},

		/** Starts Chrome on this pantalla, which then sounds although nobody has touched it. */
		command() {
			return `chrome --kiosk --autoplay-policy=no-user-gesture-required "${this.addressOf(this.form)}"`
		},

		sidebarName() {
			return this.form.id === null ? 'Nueva pantalla' : this.savedName
		},
	},

	async created() {
		await this.load()
	},

	methods: {
		/**
		 * Where a pantalla opens.
		 *
		 * @param pantalla
		 * @param pantalla.slug
		 */
		addressOf({ slug }) {
			return window.location.origin + generateUrl(`/apps/totem/display/${slug}`)
		},

		async remove() {
			const asked = this.form
			const undone = `eliminar «${this.savedName}»`
			const fallback = 'No se pudo eliminar la pantalla.'
			this.forgetOutcome()
			try {
				await admin.pantallas.remove(asked.id)
			} catch (error) {
				this.tellFailure(asked, await reasonFor(error, { gone: 'Esta pantalla ya no existe.', fallback }), fallback, undone)
				if (isGone(error)) {
					await this.load()
				}
				return
			}
			this.form = blankForm()
			this.notice = 'Pantalla eliminada.'
			await this.load()
		},

		async tryAnnouncement() {
			this.forgetOutcome()
			try {
				await testAnnouncement({ volume: this.form.volume, voice: this.form.voice })
			} catch (error) {
				warnError('probar aviso', error)
				this.error = 'No se pudo reproducir el aviso.'
			}
		},

		formOf(pantalla) {
			return { id: pantalla.id, slug: pantalla.slug, name: pantalla.name, servicioIds: [...pantalla.servicioIds], volume: pantalla.volume, voice: pantalla.voice }
		},

		pick(pantalla) {
			this.form = this.formOf(pantalla)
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
			const { id, name, servicioIds, volume, voice } = this.form
			return this.saveForm('pantallas', { id, name, servicioIds, volume, voice }, { gone: 'Esta pantalla ya no existe.', fallback: 'No se pudo guardar la pantalla.' })
		},

		async load() {
			try {
				this.pantallas = await admin.pantallas.list()
				this.loadFailed = false
			} catch (error) {
				warnError('pantallas list', error)
				this.loadFailed = true
			}
			this.loaded = true
		},
	},
}
</script>
