<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<div class="totem-chart" :class="{ 'totem-chart--columns': columns }">
		<ul class="totem-chart__key" aria-label="Partes de cada barra">
			<li v-for="part in PARTS" :key="part.name">
				<span class="totem-chart__swatch" :class="`totem-chart__part--${part.name}`" />{{ part.label }}
			</li>
		</ul>
		<template v-for="group in groups" :key="group.label">
			<h4 v-if="group.label">
				{{ group.label }}
			</h4>
			<ul class="totem-chart__bars">
				<li v-for="bar in barsOf(group.rows)" :key="bar.key" :aria-hidden="bar.future">
					<span v-if="!bar.future" class="totem-sr">{{ bar.spoken }}</span>
					<span class="totem-chart__name" aria-hidden="true">{{ bar.name }}</span>
					<span class="totem-chart__track" aria-hidden="true">
						<span class="totem-chart__bar" :style="{ '--share': bar.share }">
							<span
								v-for="part in bar.parts"
								:key="part.name"
								:class="`totem-chart__part--${part.name}`"
								:style="{ flexGrow: part.n }"
								:title="part.text" />
						</span>
						<span class="totem-chart__n">{{ bar.n }}</span>
					</span>
				</li>
			</ul>
		</template>
	</div>
</template>

<script>
import { count } from './format.js'

const PARTS = [
	{ name: 'atendidos', label: 'Atendidos' },
	{ name: 'noShow', label: 'No se presentó' },
	{ name: 'sinAtender', label: 'Sin atender' },
]

/**
 * The emitidos of each row as a bar split into its three outcomes, all on one scale: a bar per unidad, or a column
 * per day with `columns`. The numbers are those of the tables; a screen reader reads them bar by bar.
 */
export default {
	name: 'StatsChart',
	props: {
		/** @type {{ label?: string, rows: { key: string, label: string, tick?: string, future?: boolean, figure: object }[] }[]} */
		groups: { type: Array, required: true },
		columns: { type: Boolean, default: false },
	},

	data() {
		return { PARTS }
	},

	computed: {
		max() {
			return Math.max(1, ...this.groups.flatMap(({ rows }) => rows.map((row) => row.figure.total.emitidos)))
		},
	},

	methods: {
		barsOf(rows) {
			return rows.map(({ key, label, tick, future, figure: { total } }) => {
				const parts = PARTS.map((part) => ({ name: part.name, n: total[part.name], text: `${part.label}: ${count(total[part.name])}` }))
				return {
					key,
					future,
					name: tick ?? label,
					spoken: `${label}. Tickets emitidos: ${count(total.emitidos)}. ${parts.map((part) => part.text).join('. ')}.`,
					share: total.emitidos / this.max,
					parts: parts.filter((part) => part.n > 0),
					n: this.isWritten(total.emitidos, rows) ? count(total.emitidos) : '',
				}
			})
		},

		/**
		 * A bar always has its number beside it. A column has room for one only in a week; in a month the tallest has it.
		 *
		 * @param n
		 * @param rows
		 */
		isWritten(n, rows) {
			return !this.columns || (n > 0 && (rows.length <= 7 || n === this.max))
		},
	},
}
</script>

<style scoped>
.totem-chart ul {
	margin: 0;
	padding: 0;
	list-style: none;
}

.totem-chart h4 {
	margin: calc(var(--default-grid-baseline) * 3) 0 var(--default-grid-baseline);
	font-size: 1em;
	color: var(--color-text-maxcontrast);
}

.totem-chart .totem-chart__key {
	display: flex;
	flex-wrap: wrap;
	gap: var(--default-grid-baseline) calc(var(--default-grid-baseline) * 4);
	margin-block-end: calc(var(--default-grid-baseline) * 3);
	font-size: var(--font-size-small);
	color: var(--color-text-maxcontrast);
}

.totem-chart__swatch {
	display: inline-block;
	width: 0.8em;
	height: 0.8em;
	margin-inline-end: calc(var(--default-grid-baseline) * 1.5);
	border-radius: 0.2em;
}

.totem-chart__part--atendidos {
	background: var(--color-primary-element);
}

.totem-chart__part--noShow {
	background: var(--color-element-warning);
}

.totem-chart__part--sinAtender {
	background: var(--color-element-info);
}

/* A bar takes its share of the room its number leaves: 4em at the end of a row, 1.5em over a column. */
.totem-chart__bars li {
	position: relative;
	display: grid;
	grid-template-columns: minmax(7em, 30%) minmax(0, 1fr);
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 3);
	padding-block: var(--default-grid-baseline);
}

.totem-chart__name {
	font-weight: 600;
	overflow-wrap: anywhere;
}

.totem-chart__track {
	display: flex;
	align-items: center;
	justify-content: space-between;
}

.totem-chart__bar {
	display: flex;
	gap: 2px;
	width: calc(var(--share) * (100% - 4em));
	height: 1.25em;
}

.totem-chart__bar > * {
	flex: 0 1 0;
	/* One ticket beside a thousand still shows. */
	min-width: 2px;
	min-height: 2px;
}

.totem-chart__bar > :last-child {
	border-start-end-radius: 4px;
	border-end-end-radius: 4px;
}

.totem-chart__n {
	font-weight: 700;
	line-height: 1.5;
	font-variant-numeric: tabular-nums;
}

.totem-chart--columns .totem-chart__bars {
	display: flex;
}

.totem-chart--columns .totem-chart__bars li {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column-reverse;
	gap: var(--default-grid-baseline);
	padding: 0;
}

.totem-chart--columns .totem-chart__name {
	height: 1.5em;
	font-size: var(--font-size-small);
	font-weight: normal;
	overflow-wrap: normal;
	white-space: nowrap;
	color: var(--color-text-maxcontrast);
}

.totem-chart--columns .totem-chart__track {
	flex-direction: column-reverse;
	justify-content: flex-start;
	width: 100%;
	height: 13em;
	border-block-end: 1px solid var(--color-border-maxcontrast);
}

.totem-chart--columns .totem-chart__bar {
	flex-direction: column-reverse;
	width: min(1.75em, 100% - 4px);
	height: calc(var(--share) * (100% - 1.5em));
}

.totem-chart--columns .totem-chart__bar > :last-child {
	border-radius: 4px 4px 0 0;
}

/* On a phone a week's weekday stands over its number. */
@container (max-width: 560px) {
	.totem-chart--columns .totem-chart__name {
		width: min-content;
		height: 3em;
		text-align: center;
		white-space: normal;
	}
}
</style>
