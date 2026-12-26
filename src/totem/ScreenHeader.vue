<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script setup>
import { vFit } from './fit.js'

defineProps({
	/** The centre's name. */
	establishment: { type: String, required: true },
	/** None on the turno's screen and without connection. */
	title: { type: String, default: '' },
	/** The step the patient is on, from 0: it and the ones before it are lit. Below 0 there are no steps. */
	step: { type: Number, required: true },
})

const STEPS = ['Elige tu unidad', 'Responde', 'Retira tu ticket']
</script>

<!-- What stands beside the centre's name is the screen's: the clock, or the way back. -->
<template>
	<header class="t-head">
		<p><span>{{ establishment }}</span><slot /></p>
		<div v-if="title"><h1 v-fit>{{ title }}</h1></div>
		<ol v-if="step >= 0">
			<li
				v-for="(name, i) in STEPS"
				:key="name"
				:class="{ on: i <= step }"
				:aria-current="i === step ? 'step' : null">
				{{ name }}
			</li>
		</ol>
	</header>
</template>

<style>
/* Sized in the design pixels (--k) of the screen that holds it, which is also the size container `scr`. The title
   takes at most --title, and less when a word of it is wider than the screen or it is taller than two lines of that
   size (fit.js), so a long name leaves the rest of the screen its room. */
.t-head { --title: 88; flex: none; display: grid; grid-template-columns: minmax(0, 1fr); gap: calc(30 * var(--k)); padding: calc(40 * var(--k)) calc(56 * var(--k)) calc(44 * var(--k)); background: var(--color-primary-element); color: var(--color-primary-element-text); line-height: 1.12; }
.t-head p { display: flex; justify-content: space-between; align-items: center; gap: calc(24 * var(--k)); margin: 0; font-size: calc(38 * var(--k)); font-weight: 700; }
.t-head time { font-size: calc(48 * var(--k)); font-variant-numeric: tabular-nums; }
.t-head > div { max-height: calc(2 * 1.12 * var(--title) * var(--k)); }
.t-head h1 { margin: 0; color: inherit; font-size: calc(min(var(--f), var(--title)) * var(--k)); font-weight: 700; line-height: 1.12; text-wrap: balance; }
.t-head ol { display: grid; grid-template-columns: repeat(3, 1fr); gap: calc(16 * var(--k)); margin: 0; padding: 0; list-style: none; font-size: calc(32 * var(--k)); font-weight: 700; }
.t-head li { padding-top: calc(14 * var(--k)); border-top: calc(10 * var(--k)) solid color-mix(in srgb, currentColor 38%, transparent); }
.t-head li.on { border-color: currentColor; }
@container scr (aspect-ratio > 1) {
	.t-head { --title: 68; gap: calc(14 * var(--k)); padding: calc(24 * var(--k)) calc(56 * var(--k)) calc(26 * var(--k)); }
	.t-head p { font-size: calc(32 * var(--k)); }
	.t-head ol { font-size: calc(28 * var(--k)); }
	.t-head li { padding-top: calc(8 * var(--k)); border-top-width: calc(8 * var(--k)); }
}
</style>
