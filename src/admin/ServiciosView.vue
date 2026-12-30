<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<ConfigSection
		title="Unidades y ventanillas"
		subtitle="Toca una ventanilla para editar solo esa."
		newLabel="Nueva unidad"
		:editing="editing"
		:sidebarName="sidebarName"
		:sidebarSubname="sidebarSubname"
		:sidebarKey="`${form.plural}-${form.id}`"
		@new="startNew"
		@close="closeForm">
		<template #list>
			<ListNotice plural="unidades" :failed="loadFailed" :empty="loaded && !servicios.length" />
			<div class="totem-tiles">
				<article
					v-for="servicio in servicios"
					:key="servicio.id"
					class="totem-tile"
					:class="{ 'totem-tile--selected': isEditing('servicios', servicio) }"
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
							<NcButton
								alignment="start-reverse"
								wide
								:variant="isEditing('boxes', box) ? 'secondary' : 'tertiary'"
								:aria-pressed="String(isEditing('boxes', box))"
								@click="pick(box, 'boxes')">
								<template #icon>
									<Pencil :size="20" />
								</template>
								{{ box.name }}
								<small>{{ box.servicioIds.length > 1 ? `También ${helpedBy(box)}` : `Solo ${servicio.name}` }}</small>
							</NcButton>
						</li>
					</ul>
					<NcNoteCard v-if="addFailure.servicioId === servicio.id" type="error">
						{{ addFailure.reason }}
					</NcNoteCard>
					<footer>
						<NcButton
							:aria-label="`Editar unidad ${servicio.name}`"
							:aria-pressed="String(isEditing('servicios', servicio))"
							@click="pick(servicio, 'servicios')">
							<template #icon>
								<Pencil :size="20" />
							</template>
							Editar unidad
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
			<form v-if="form.plural === 'boxes'" class="totem-form" @submit.prevent="saveBox">
				<NcTextField v-model="form.name" label="Nombre de la ventanilla" maxlength="14" />
				<label class="totem-label">
					<span>Pertenece a</span>
					<select v-model="form.own" class="totem-input">
						<option v-for="servicio in servicios" :key="servicio.id" :value="servicio.id">
							{{ servicio.name }}
						</option>
					</select>
				</label>
				<ServicioChecks
					v-if="servicios.length > 1"
					v-model="form.helps"
					legend="También atiende"
					:servicios="servicios.filter(({ id }) => id !== form.own)" />
				<div class="totem-form__foot">
					<FormOutcome :error="error" :notice="notice" />
					<SaveButton label="Guardar ventanilla" :saving="saving" :saved="isSaved" />
				</div>
				<ConfirmDelete label="Eliminar ventanilla" :question="`¿Eliminar ${saved.name}?`" @confirm="removeBox" />
			</form>
			<form v-else class="totem-form" @submit.prevent="save">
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

const blankForm = () => ({ plural: 'servicios', id: null, name: '', prefix: '', dailyQuota: '', opens: '08:00', closes: '17:00', color: COLORS[0].hex, active: true, isSector: false })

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
		/** The open record as the server has it, so no title or question follows what is half-typed. */
		saved() {
			return this[this.form.plural].find(({ id }) => id === this.form.id) ?? this.form
		},

		/** The name of the unidad the open ventanilla belongs to on the server. */
		savedOwn() {
			return this.servicios.find(({ id }) => id === this.saved.servicioIds[0])?.name
		},

		sidebarName() {
			return this.form.id === null ? 'Nueva unidad' : this.saved.name
		},

		sidebarSubname() {
			if (this.form.plural === 'boxes') {
				return `Editar ventanilla de ${this.savedOwn}`
			}
			return this.form.id === null ? 'Completa el formulario' : 'Editar unidad'
		},

		/** The open ventanilla as a notice names it: each unidad can have its «Ventanilla 1». */
		savedBox() {
			return `«${this.saved.name}» de «${this.savedOwn}»`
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

		isEditing(plural, { id }) {
			return this.editing && this.form.plural === plural && this.form.id === id
		},

		formOf(record, plural) {
			if (plural === 'boxes') {
				const [own, ...helps] = record.servicioIds
				return { ...record, plural, own, helps }
			}
			return { ...record, plural, dailyQuota: record.dailyQuota ?? '' }
		},

		pick(record, plural) {
			this.form = this.formOf(record, plural)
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
			const { plural, dailyQuota, ...servicio } = this.form
			return this.saveForm(plural, { ...servicio, dailyQuota: dailyQuota === '' ? null : Number(dailyQuota) }, { gone: 'Esta unidad ya no existe.', fallback: 'No se pudo guardar la unidad.' })
		},

		/** The unidad it belongs to goes first. `helps` still holds it when it was ticked before it was chosen there. */
		saveBox() {
			const { plural, id, name, own, helps } = this.form
			return this.saveForm(plural, { id, name, servicioIds: [own, ...helps.filter((helped) => helped !== own)] }, { gone: 'Esta ventanilla ya no existe.', fallback: 'No se pudo guardar la ventanilla.', record: this.savedBox })
		},

		/**
		 * «+ Ventanilla» in the list: stored at once.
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
			try {
				this.putInList('boxes', await admin.boxes.save(null, { name: nextName(this.boxesOf(id)), servicioIds: [id] }))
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

		async removeBox() {
			const asked = this.form
			const undone = `eliminar ${this.savedBox}`
			const fallback = 'No se pudo eliminar la ventanilla.'
			this.forgetOutcome()
			try {
				await admin.boxes.remove(asked.id)
			} catch (error) {
				this.tellFailure(asked, await reasonFor(error, { gone: 'Esta ventanilla ya no existe.', fallback }), fallback, undone)
				if (isGone(error)) {
					await this.load()
				}
				return
			}
			this.boxes = this.boxes.filter(({ id }) => id !== asked.id)
			if (this.isOpen(asked)) {
				this.closeForm()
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
