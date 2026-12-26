<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<article
		class="totem-tile totem-live"
		:class="{ 'totem-tile--selected': editing, 'totem-live--upright': upright }"
		:aria-labelledby="titleId">
		<div class="totem-live__shot">
			<!-- Light as the real screen is, whatever theme the person chose. -->
			<div class="totem-live__screen" data-theme-light inert>
				<slot name="screen" />
			</div>
		</div>
		<div class="totem-live__facts">
			<h3 :id="titleId">
				{{ name }}
			</h3>
			<dl>
				<slot name="facts" />
				<dt>Dirección</dt>
				<dd><code class="totem-address">{{ url }}</code></dd>
			</dl>
			<footer>
				<NcButton
					:aria-label="`Editar ${name}`"
					:aria-pressed="String(editing)"
					@click="$emit('edit')">
					<template #icon>
						<Pencil :size="20" />
					</template>
					Editar
				</NcButton>
				<NcButton
					:aria-label="`Abrir ${name}`"
					:href="url"
					target="_blank"
					rel="noopener noreferrer">
					<template #icon>
						<OpenInNew :size="20" />
					</template>
					Abrir
				</NcButton>
				<CopyButton label="Copiar dirección" :text="url" :aria-describedby="titleId" />
			</footer>
		</div>
	</article>
</template>

<script>
import { useId } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import OpenInNew from 'vue-material-design-icons/OpenInNew.vue'
import Pencil from 'vue-material-design-icons/Pencil.vue'
import CopyButton from './CopyButton.vue'

/**
 * A pantalla or a tótem in its list: a small view of its real screen, which nobody can touch, tab to or hear, beside
 * its facts, its address and what can be done with it. The `screen` slot fills the size container `scr`.
 */
export default {
	name: 'LiveTile',
	components: { CopyButton, NcButton, OpenInNew, Pencil },
	props: {
		name: { type: String, required: true },
		/** The address of the real screen, absolute, so it can be pasted into the computer that shows it. */
		url: { type: String, required: true },
		/** Whether its editor is open. */
		editing: { type: Boolean, default: false },
		/** Whether the screen stands upright, as a tótem does. */
		upright: { type: Boolean, default: false },
	},

	emits: ['edit'],
	setup: () => ({ titleId: useId() }),
}
</script>
