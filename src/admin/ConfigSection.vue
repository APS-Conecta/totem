<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<NcAppContent>
		<div
			ref="pane"
			class="totem-pane"
			:class="{ 'totem-pane--docked': editing }"
			@vue:mounted="openFirst"
			@vue:updated="openFirst">
			<PaneHeader :title="title" :subtitle="subtitle">
				<template #actions>
					<NcButton variant="primary" @click="$emit('new')">
						{{ newLabel }}
					</NcButton>
				</template>
			</PaneHeader>
			<slot name="list" />
		</div>
	</NcAppContent>

	<NcAppSidebar
		v-if="editing"
		:key="sidebarKey"
		:name="sidebarName"
		:subname="sidebarSubname"
		@opened="keepField"
		@close="$emit('close')">
		<div class="totem-side" @focusout="leaveField">
			<slot name="form" />
		</div>
	</NcAppSidebar>
</template>

<script>
import NcAppContent from '@nextcloud/vue/components/NcAppContent'
import NcAppSidebar from '@nextcloud/vue/components/NcAppSidebar'
import NcButton from '@nextcloud/vue/components/NcButton'
import PaneHeader from '../staff/PaneHeader.vue'

/**
 * The chrome the three configuration lists share: the title, the "new" button, the list, and the sidebar
 * that holds the form of the record being edited. The view owns the data; this owns the layout.
 */
export default {
	name: 'ConfigSection',
	components: { NcAppContent, NcAppSidebar, NcButton, PaneHeader },
	props: {
		title: { type: String, required: true },
		subtitle: { type: String, default: '' },
		newLabel: { type: String, required: true },
		/** True while a record (new or existing) is open in the sidebar. */
		editing: { type: Boolean, default: false },
		sidebarName: { type: String, default: '' },
		sidebarSubname: { type: String, default: '' },
		/** Changes with the record, so the sidebar remounts and a half-armed confirmation cannot cross over. */
		sidebarKey: { type: [String, Number], default: 'new' },
	},

	emits: ['new', 'close'],

	created() {
		this.decided = false
		this.left = {}
	},

	methods: {
		/**
		 * On a wide window, open the first record as a person would: with the button that says it is open
		 * (`aria-pressed`). A ventanilla, a row in the tile of its unidad, does not count. Decided once, when the list
		 * arrives, so a record that was closed stays closed.
		 */
		openFirst() {
			const first = this.$refs.pane?.querySelector(':not(li) > [aria-pressed]')
			if (this.decided || !first) {
				return
			}
			this.decided = true
			if (window.innerWidth > 1180 && !this.editing) {
				first.click()
			}
		},

		/**
		 * Remember the field the focus left the form from, and where it went.
		 *
		 * @param event
		 */
		leaveField(event) {
			const { currentTarget, target, relatedTarget } = event
			this.left = currentTarget.contains(relatedTarget) ? {} : { field: target, to: relatedTarget }
		},

		/**
		 * NcAppSidebar gives its title the focus once it has slid in, just before it says so: a person who is already in
		 * a field gets it back, or the rest of what they type is lost.
		 */
		keepField() {
			if (this.left.to === document.activeElement) {
				this.left.field.focus()
			}
		},
	},
}
</script>
