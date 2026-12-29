<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!--
	What a Pantalla draws, from the llamados it is given: it asks the server nothing and makes no sound. It fills an
	element that is the size container `scr`, sized from --k, one design pixel fitted to that element, and laid out by
	its aspect ratio (docs/adr/0006); the approved mockup is docs/mockups/redesign.html, tab «Pantalla».
-->
<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import ArrowRightBold from 'vue-material-design-icons/ArrowRightBold.vue'
import Bullhorn from 'vue-material-design-icons/Bullhorn.vue'
import TicketConfirmationOutline from 'vue-material-design-icons/TicketConfirmationOutline.vue'
import { readableOn } from '../lib/color.js'
import { vFit } from '../totem/fit.js'

const props = defineProps({
	/** The centre's name. */
	establishment: { type: String, required: true },
	/** The llamados of the Día as the feed gives them (DisplayFeed), oldest first. */
	llamados: { type: Array, required: true },
	/** The one on the card: with none, the screen says what to do. */
	current: { type: Object, default: null },
	/** Those that wait for the card, in order, one for each turno. */
	waiting: { type: Array, default: () => [] },
	/** Whether the current llamado is new: its frame shows. */
	pulse: { type: Boolean, default: false },
	/** Why the last ask got no feed: 'offline', 'missing' (the address is of no Pantalla) or '' when it got one. */
	failure: { type: String, default: '' },
})

const ROWS = 6
const NEXT_ROWS = 3
const STEPS = [
	[TicketConfirmationOutline, 'Ten tu ticket a mano'],
	[Bullhorn, 'Escucha el aviso'],
	[ArrowRightBold, 'Ve a tu ventanilla'],
]

const now = ref(new Date())
const clock = computed(() => String(now.value.getHours()).padStart(2, '0') + ':' + String(now.value.getMinutes()).padStart(2, '0'))
const date = computed(() => now.value.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' }))
const clockTimer = setInterval(() => {
	now.value = new Date()
}, 20000)
onBeforeUnmount(() => clearInterval(clockTimer))

/** The turnos that had the card or were missed, newest first, as many as `room`: a re-llamado moves its turno up. */
function recent(room) {
	const seen = new Set([props.current, ...props.waiting].map((call) => call?.label))
	const rows = []
	for (const call of [...props.llamados].reverse()) {
		if (seen.has(call.label)) {
			continue
		}
		seen.add(call.label)
		rows.push(call)
		if (rows.length === room) {
			break
		}
	}
	return rows
}

/** The column's lists from the top, which share its six rows. */
const lists = computed(() => {
	const next = props.waiting.slice(0, NEXT_ROWS)
	const room = ROWS - next.length
	const last = { title: 'Últimos llamados', rows: recent(room), room }
	return next.length > 0 ? [{ title: 'Enseguida', rows: next, room: next.length, next: true }, last] : [last]
})
const listRows = computed(() => lists.value.map(({ room }) => `auto repeat(${room}, minmax(0, 1fr))`).join(' '))
</script>

<template>
	<div class="d-screen">
		<header class="d-top">
			<span class="d-centre">{{ establishment }}</span>
			<strong v-if="failure === 'offline'">Sin conexión</strong>
			<span class="d-date">{{ date }}</span>
			<time>{{ clock }}</time>
		</header>

		<div v-if="failure === 'missing'" class="d-idle" role="status">
			<p>Esta pantalla no existe. Revisa la dirección en Tótem, Pantallas.</p>
		</div>
		<div v-else-if="!current" class="d-idle" role="status">
			<h2>Espera aquí tu llamado</h2>
			<ul>
				<li v-for="[icon, step] in STEPS" :key="step">
					<component :is="icon" />{{ step }}
				</li>
			</ul>
		</div>
		<template v-else>
			<div
				class="d-now"
				:class="{ pulse }"
				role="status"
				:style="{ '--c': current.color }">
				<div class="d-unidad" :style="{ background: current.color, color: readableOn(current.color) }">
					<span class="d-room"><span v-fit>{{ current.servicio }}</span></span>
					<span v-if="current.preferente" class="d-chip">Preferente</span>
				</div>
				<div class="d-number">
					<span class="d-room"><span v-fit>{{ current.label }}</span></span>
				</div>
				<div class="d-to">
					<ArrowRightBold />
					<span class="d-room"><span v-fit><b v-fit>{{ current.box }}</b><small v-if="current.boxServicio">{{ current.boxServicio }}</small></span></span>
				</div>
			</div>
			<div class="d-list" :style="{ gridTemplateRows: listRows }">
				<template v-for="{ title, rows, next } in lists" :key="title">
					<h2 :class="{ 'd-next': next }">
						{{ title }}
					</h2>
					<div
						v-for="row in rows"
						:key="row.label"
						class="d-row"
						:class="{ 'd-next': next }"
						:style="{ '--c': row.color }">
						<span class="d-room"><span v-fit class="d-label">{{ row.label }}</span></span>
						<span class="d-room"><span v-fit class="d-place"><b v-fit>{{ row.box }}</b><small>{{ row.boxServicio ?? row.servicio }}</small></span></span>
					</div>
				</template>
			</div>
		</template>
	</div>
</template>

<style>
/* Its colours are Nextcloud's variables and its fonts the theme's: body text through --font-face, headings through the
   theme's heading font. A unidad's colour is data (--c). A .d-room holds one text at the largest size that fits it
   (fit.js), up to the size the mockup gives it. A ventanilla's name fits its line by itself, so the unidad's name under
   it is the one that gives way when both need more room than there is. */
.d-screen { --k: min(100cqw / 1920, 100cqh / 1080); width: 100%; height: 100%; overflow: hidden; display: grid; grid-template: calc(124 * var(--k)) minmax(0, 1fr) / minmax(0, 64fr) minmax(0, 36fr); background: var(--color-main-background); color: var(--color-main-text); line-height: 1.08; }
.d-screen * { box-sizing: border-box; min-width: 0; }
.d-screen h2, .d-screen p, .d-screen ul { margin: 0; padding: 0; }
.d-screen .material-design-icon svg { width: 100%; height: 100%; }
.d-room { flex: 1; min-height: 0; display: flex; flex-direction: column; justify-content: center; }

.d-top { grid-column: 1 / -1; display: flex; align-items: center; gap: calc(36 * var(--k)); padding: 0 calc(48 * var(--k)); background: var(--color-primary-element); color: var(--color-primary-element-text); font-size: calc(46 * var(--k)); font-weight: 800; }
.d-centre { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.d-top strong { flex: none; padding: calc(8 * var(--k)) calc(28 * var(--k)); border-radius: calc(99 * var(--k)); background: var(--color-main-background); color: var(--color-error-text); font-size: calc(34 * var(--k)); font-weight: inherit; }
.d-date { flex: none; margin-inline-start: auto; font-size: calc(38 * var(--k)); font-weight: 600; }
.d-top time { flex: none; font-size: calc(80 * var(--k)); font-weight: 900; font-variant-numeric: tabular-nums; }

.d-now { position: relative; display: grid; grid-template-rows: minmax(0, 24fr) minmax(0, 43fr) minmax(0, 33fr); font-weight: 900; }
.d-now > * { min-height: 0; display: flex; align-items: center; gap: calc(40 * var(--k)); padding: 0 calc(56 * var(--k)); }
.d-now .d-room { align-self: stretch; }
.d-unidad .d-room { margin-block: calc(16 * var(--k)); }
.d-unidad .d-room > * { font-size: calc(min(var(--f), 120) * var(--k)); text-wrap: balance; }
.d-chip { flex: none; padding: calc(8 * var(--k)) calc(34 * var(--k)); border-radius: calc(99 * var(--k)); background: var(--color-main-background); color: var(--color-main-text); font-size: calc(40 * var(--k)); font-weight: 700; }
.d-number .d-room > * { font-size: calc(min(var(--f), 250) * var(--k)); line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }
.d-to { background: color-mix(in srgb, var(--c) 13%, var(--color-main-background)); }
.d-to .material-design-icon { flex: none; width: calc(170 * var(--k)); height: calc(170 * var(--k)); color: var(--c); }
.d-to b { display: block; font-size: calc(min(var(--f), 150) * var(--k)); font-weight: inherit; white-space: nowrap; }
.d-to small { display: block; font-size: calc(min(var(--f), 52) * var(--k)); font-weight: 700; }
/* New-call cue for people who cannot hear: a frame in the unidad's colour that breathes at 1 Hz while the call is new
   (still under reduced motion). */
.d-now.pulse::after { content: ""; position: absolute; inset: 0; padding: 0; pointer-events: none; box-shadow: inset 0 0 0 calc(14 * var(--k)) var(--c); animation: ring 1s ease-in-out infinite; }
@keyframes ring { 0%, 100% { opacity: 0; } 50% { opacity: 1; } }

.d-list { display: grid; overflow: hidden; border-inline-start: calc(4 * var(--k)) solid var(--color-border); }
.d-list h2 { padding: calc(30 * var(--k)) calc(40 * var(--k)) calc(20 * var(--k)); font-size: calc(50 * var(--k)); font-weight: 700; line-height: inherit; }
.d-row { display: flex; gap: calc(22 * var(--k)); padding: 0 calc(40 * var(--k)) 0 calc(28 * var(--k)); border-top: calc(3 * var(--k)) solid var(--color-border); border-inline-start: calc(18 * var(--k)) solid var(--c); }
.d-label { font-size: calc(min(var(--f), 56) * var(--k)); font-weight: 900; font-variant-numeric: tabular-nums; white-space: nowrap; }
.d-place { text-align: end; }
.d-place b { display: block; font-size: calc(min(var(--f), 36) * var(--k)); font-weight: 800; white-space: nowrap; }
.d-place small { display: block; color: var(--color-text-maxcontrast); font-size: calc(min(var(--f), 28) * var(--k)); font-weight: 600; }
.d-next { background: var(--color-primary-element-light); color: var(--color-primary-element-light-text); }
.d-next.d-row { border-top-color: var(--color-primary-element-light-hover); }
.d-next small { color: inherit; }

.d-idle { grid-area: 2 / 1 / -1 / -1; display: flex; flex-direction: column; justify-content: center; gap: calc(50 * var(--k)); padding: calc(56 * var(--k)); background: color-mix(in srgb, var(--color-primary-element-light) 25%, var(--color-main-background)); font-weight: 700; }
.d-idle h2 { font-size: calc(170 * var(--k)); line-height: inherit; text-wrap: balance; }
.d-idle p { font-size: calc(110 * var(--k)); text-wrap: balance; }
.d-idle ul { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: calc(20 * var(--k)); list-style: none; font-size: calc(58 * var(--k)); text-align: center; }
.d-idle li { padding: calc(40 * var(--k)) calc(24 * var(--k)); border-radius: calc(26 * var(--k)); background: var(--color-primary-element-light); color: var(--color-primary-element-light-text); }
.d-idle .material-design-icon { width: calc(180 * var(--k)); height: calc(180 * var(--k)); margin: 0 auto calc(10 * var(--k)); }

@container scr (aspect-ratio <= 1) {
	.d-screen { --k: min(100cqw / 1080, 100cqh / 1920); grid-template: calc(130 * var(--k)) minmax(0, 52fr) minmax(0, 48fr) / minmax(0, 1fr); }
	/* The date sits under the centre's name, and «Sin conexión» takes its place. */
	.d-top { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-content: center; gap: calc(4 * var(--k)) calc(36 * var(--k)); font-size: calc(42 * var(--k)); }
	.d-centre { -webkit-line-clamp: 1; }
	.d-top strong, .d-date { grid-area: 2 / 1; justify-self: start; margin: 0; font-size: calc(30 * var(--k)); }
	.d-top strong { padding-block: calc(4 * var(--k)); }
	.d-top strong + .d-date { display: none; }
	.d-top time { grid-area: 1 / 2 / 3 / 3; }
	.d-number .d-room > * { font-size: calc(min(var(--f), 218) * var(--k)); }
	.d-list { border-inline-start: 0; border-top: calc(4 * var(--k)) solid var(--color-border); }
	.d-label { font-size: calc(min(var(--f), 66) * var(--k)); }
	.d-place b { font-size: calc(min(var(--f), 42) * var(--k)); }
	.d-place small { font-size: calc(min(var(--f), 34) * var(--k)); }
	.d-idle ul { font-size: calc(42 * var(--k)); }
	.d-idle .material-design-icon { width: calc(170 * var(--k)); height: calc(170 * var(--k)); }
}
@media (prefers-reduced-motion: reduce) {
	.d-now.pulse::after { animation: none; }
}
</style>
