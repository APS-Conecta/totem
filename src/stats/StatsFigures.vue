<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<div class="totem-stats__figures" role="group" aria-label="Totales del período">
		<div
			v-for="figure in figures"
			:key="figure.label"
			class="totem-stats__figure">
			<div class="totem-stats__figure-n">
				{{ figure.n }}
			</div>
			<div class="totem-stats__figure-label">
				{{ figure.label }}
			</div>
		</div>
	</div>
</template>

<script>
import { count } from './format.js'

/** The six numbers of a period. `total` is the board's whole-period figure. */
export default {
	name: 'StatsFigures',
	props: {
		total: { type: Object, required: true },
	},

	computed: {
		figures() {
			const { preferente, general, total } = this.total
			return [
				['Tickets emitidos', total.emitidos],
				['Preferentes', preferente.emitidos],
				['Generales', general.emitidos],
				['Atendidos', total.atendidos],
				['No se presentó', total.noShow],
				['Sin atender', total.sinAtender],
			].map(([label, n]) => ({ label, n: count(n) }))
		},
	},
}
</script>

<style scoped>
.totem-stats__figures {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-container);
	overflow: hidden;
}

.totem-stats__figure {
	min-width: 0;
	padding: calc(var(--default-grid-baseline) * 3) calc(var(--default-grid-baseline) * 4);
	/* The line left of the first figure of each row falls outside the box. */
	margin-inline-start: -1px;
	border-inline-start: 1px solid var(--color-border);
}

.totem-stats__figure-n {
	font-size: 2em;
	font-weight: 700;
	line-height: 1.1;
	font-variant-numeric: tabular-nums;
}

.totem-stats__figure-label {
	font-size: var(--font-size-small);
	color: var(--color-text-maxcontrast);
}
</style>
