<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<NcButton variant="tertiary" @click="copy">
		<template #icon>
			<ContentCopy :size="20" />
		</template>
		<span aria-live="polite">{{ copied.text === text ? copied.says : label }}</span>
	</NcButton>
</template>

<script>
import NcButton from '@nextcloud/vue/components/NcButton'
import ContentCopy from 'vue-material-design-icons/ContentCopy.vue'

/** Puts a text on the clipboard and says on itself whether it could. */
export default {
	name: 'CopyButton',
	components: { ContentCopy, NcButton },
	props: {
		/** What it says until it is pressed. */
		label: { type: String, required: true },
		text: { type: String, required: true },
	},

	data() {
		return { copied: {} }
	},

	methods: {
		/** `copied` keeps the text it is about, so the button does not say it of another one. */
		async copy() {
			const text = this.text
			try {
				await window.navigator.clipboard.writeText(text)
				this.copied = { text, says: 'Copiado' }
			} catch {
				this.copied = { text, says: 'No se pudo copiar' }
			}
		},
	},
}
</script>
