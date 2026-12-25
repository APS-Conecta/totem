<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<div class="totem-save">
		<NcButton type="submit" variant="primary" :disabled="saving">
			<template v-if="saving" #icon>
				<NcLoadingIcon />
			</template>
			{{ label }}
		</NcButton>
		<span role="status">
			<span v-if="saving" class="totem-sr">Se está guardando.</span>
			<span v-else-if="saved" class="totem-save__done">Guardado.</span>
		</span>
	</div>
</template>

<script>
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'

/** The submit button of a configuration form, with what the save is doing: a spinner in it, then "Guardado." beside it. */
export default {
	name: 'SaveButton',
	components: { NcButton, NcLoadingIcon },
	props: {
		/** What the button says, busy or not ("Guardar ventanilla"). */
		label: { type: String, required: true },
		saving: { type: Boolean, default: false },
		saved: { type: Boolean, default: false },
	},
}
</script>

<style scoped>
.totem-save {
	display: flex;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 3);
}

.totem-save__done {
	color: var(--color-success-text);
}
</style>
