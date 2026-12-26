<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<ConfigSection
		title="Ventanillas"
		subtitle="Cada ventanilla atiende una o más unidades y llama al ticket que lleva más tiempo esperando."
		newLabel="Nueva ventanilla"
		:editing="editing"
		:sidebarName="sidebarName"
		:sidebarSubname="form.id === null ? 'Completa el formulario' : 'Editar ventanilla'"
		:sidebarKey="form.id ?? 'new'"
		@new="startNew"
		@close="closeForm">
		<template #list>
			<ListNotice plural="ventanillas" :failed="loadFailed" :empty="loaded && !boxes.length" />
			<div class="totem-scroll">
				<table class="totem-table">
					<caption class="totem-sr">
						Ventanillas
					</caption>
					<thead>
						<tr>
							<th>Ventanilla</th>
							<th>Atiende</th>
						</tr>
					</thead>
					<tbody>
						<tr
							v-for="box in boxes"
							:key="box.id"
							:class="{ 'totem-selected': editing && box.id === form.id }">
							<th scope="row">
								<NcButton
									variant="tertiary"
									alignment="start"
									:aria-pressed="String(editing && box.id === form.id)"
									@click="pick(box)">
									{{ box.name }}
								</NcButton>
							</th>
							<td>{{ namesOf(box.servicioIds) }}</td>
						</tr>
					</tbody>
				</table>
			</div>
		</template>

		<template #form>
			<form class="totem-form" @submit.prevent="save">
				<NcTextField v-model="form.name" label="Nombre" maxlength="14" />
				<ServicioChecks v-model="form.servicioIds" legend="Atiende" :servicios="servicios" />
				<FormOutcome :error="error" :notice="notice" />
				<SaveButton label="Guardar ventanilla" :saving="saving" :saved="isSaved" />
				<ConfirmDelete
					v-if="form.id !== null"
					:key="form.id"
					label="Eliminar ventanilla"
					:question="`¿Eliminar ${savedName}?`"
					@confirm="remove" />
			</form>
		</template>
	</ConfigSection>
</template>

<script>
import NcButton from '@nextcloud/vue/components/NcButton'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import ConfigSection from './ConfigSection.vue'
import ConfirmDelete from './ConfirmDelete.vue'
import FormOutcome from './FormOutcome.vue'
import ListNotice from './ListNotice.vue'
import SaveButton from './SaveButton.vue'
import ServicioChecks from './ServicioChecks.vue'
import { admin, warnError } from '../api.js'
import { isGone, reasonFor } from './reason.js'
import withSaving from './withSaving.js'
import withServicios from './withServicios.js'

const blankForm = () => ({ id: null, name: '', servicioIds: [] })

export default {
	name: 'BoxesView',
	components: { ConfigSection, ConfirmDelete, FormOutcome, ListNotice, NcButton, NcTextField, SaveButton, ServicioChecks },
	mixins: [withSaving, withServicios],
	data() {
		return { boxes: [], form: blankForm(), editing: false, loaded: false, loadFailed: false }
	},

	computed: {
		/** The name the box has on the server: the question must not follow what is half-typed. */
		savedName() {
			return this.boxes.find((box) => box.id === this.form.id)?.name ?? this.form.name
		},

		sidebarName() {
			return this.form.id === null ? 'Nueva ventanilla' : this.savedName
		},
	},

	async created() {
		await this.load()
	},

	methods: {
		save() {
			return this.saveForm('boxes', this.form, { gone: 'Esta ventanilla ya no existe.', fallback: 'No se pudo guardar la ventanilla.' })
		},

		formOf(box) {
			return { ...box, servicioIds: [...box.servicioIds] }
		},

		pick(box) {
			this.form = this.formOf(box)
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

		async remove() {
			this.forgetOutcome()
			try {
				await admin.boxes.remove(this.form.id)
			} catch (error) {
				this.error = await reasonFor(error, { gone: 'Esta ventanilla ya no existe.', fallback: 'No se pudo eliminar la ventanilla.' })
				if (isGone(error)) {
					await this.load()
				}
				return
			}
			this.form = blankForm()
			this.notice = 'Ventanilla eliminada.'
			await this.load()
		},

		async load() {
			try {
				this.boxes = await admin.boxes.list()
				this.loadFailed = false
			} catch (error) {
				warnError('boxes list', error)
				this.loadFailed = true
			}
			this.loaded = true
		},
	},
}
</script>
