<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script setup>
import { loadState } from '@nextcloud/initial-state'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import Lock from 'vue-material-design-icons/Lock.vue'
import { issueTurno, messageFrom, publicServicios, warnError } from '../api.js'
import { readableOn } from '../lib/color.js'
import { poll } from '../lib/poll.js'

const establishment = loadState('totem', 'establishment', 'CESFAM')
// The totem this page is (its own address), or null for the default kiosk: its unidades and its printer.
const slug = loadState('totem', 'slug', null)
const servicios = ref([])
const offline = ref(false)
const step = ref('home')
const servicio = ref(null)
const ticket = ref(null)
const issuedAt = ref(new Date())
const left = ref(0)
const issuing = ref(false)
const problem = ref('')
let countdown = null
let idle = null

/** True when this ticket is for the browser to print: the totem has no network printer (`printed` is null). */
const browserPrints = computed(() => ticket.value !== null && (ticket.value.printed ?? null) === null)

const PAGE_SIZE = 7
const page = ref(0)
const pageCount = computed(() => Math.max(1, Math.ceil(servicios.value.length / PAGE_SIZE)))
// A shrinking list must never leave the patient on a page that no longer exists.
const currentPage = computed(() => Math.min(page.value, pageCount.value - 1))
const shown = computed(() => servicios.value.slice(currentPage.value * PAGE_SIZE, (currentPage.value + 1) * PAGE_SIZE))

// The servicios, kept fresh; the same poll tells whether the server can be reached.
let polling = null
/**
 *
 */
function startPolling() {
	polling?.stop()
	polling = poll({
		load: () => publicServicios(slug),
		onData: (list) => {
			servicios.value = list
			offline.value = false
		},
		onOffline: () => {
			offline.value = true
		},
		every: 60000,
	})
}
startPolling()

// A patient may walk away mid-question or on a later page: the next one must not find their servicio or page.
/**
 *
 */
function watchIdle() {
	clearTimeout(idle)
	if (step.value === 'question' || (step.value === 'home' && currentPage.value > 0)) {
		idle = setTimeout(goHome, 30000)
	}
}

// Counts the patients who left the question: a refusal is shown only to a patient still on the question that asked.
let departures = 0

// A double tap (or a touch frame's emulated double-click) lands its second tap on the screen the first one opened:
// on Sí or No after a servicio bar, on a servicio bar after a way home. Taps on them are ignored this long after
// the tap that opened their screen. Both ends are click events' own time stamps: the time each tap happened on the
// page's monotonic performance timeline, however late its handler runs and whatever the wall clock does.
const DOUBLE_TAP_MS = 500
let screenShownAt = -Infinity
const tooSoon = (event) => event.timeStamp - screenShownAt < DOUBLE_TAP_MS

// A screen comes into view by a tap, or with nobody tapping (a timer, the offline notice clearing): then its window
// starts now, on the same timeline.
/**
 *
 * @param event
 */
function startWindow(event) {
	screenShownAt = event?.timeStamp ?? performance.now()
}

/**
 *
 * @param event
 */
function goHome(event) {
	departures += 1
	clearInterval(countdown)
	step.value = 'home'
	page.value = 0
	servicio.value = null
	ticket.value = null
	problem.value = ''
	startWindow(event)
}

/**
 *
 * @param s
 * @param event
 */
function choose(s, event) {
	if (tooSoon(event)) {
		return
	}
	servicio.value = s
	step.value = 'question'
	startWindow(event)
	watchIdle()
}

// The offline notice covers the question, and taps on it keep the question up: when it clears, Sí and No are back
// under a finger that was tapping the notice, as if the question had just appeared.
watch(offline, (isOffline) => {
	if (!isOffline && step.value === 'question' && !problem.value) {
		startWindow()
	}
})

/**
 *
 * @param preferente
 * @param event
 */
async function answer(preferente, event) {
	if (issuing.value || tooSoon(event)) {
		return
	}
	issuing.value = true
	const chosen = servicio.value // the patient may leave the question before the answer arrives
	const asked = departures
	try {
		ticket.value = await issueTurno(chosen.id, preferente, slug)
	} catch (e) {
		warnError('no se pudo sacar el turno', e)
		if (!e.response) {
			// No answer at all: the network is down, the request was not refused.
			offline.value = true
			startPolling() // look again now rather than in a minute
			return
		}
		const message = await messageFrom(e, 'No pudimos entregar tu turno. Inténtalo de nuevo.')
		// a patient who left never sees it; it is logged above
		if (asked === departures) {
			problem.value = message
		}
		return
	} finally {
		issuing.value = false
	}
	clearTimeout(idle) // the ticket screen has its own countdown
	issuedAt.value = new Date()
	servicio.value = chosen
	step.value = 'ticket'
	left.value = 8
	countdown = setInterval(() => {
		left.value -= 1
		if (left.value <= 0) {
			goHome()
		}
	}, 1000)
	// Printed by the server (true) or not (false): the browser stays out of it. Only a totem without a network
	// printer prints here, and its paper ticket must be in the page before the browser prints it.
	if (browserPrints.value) {
		await nextTick()
		window.print()
	}
}

// The root's pointerdown runs before the pager's click, so a page turn arms the idle return itself.
/**
 *
 * @param to
 */
function turnPage(to) {
	page.value = to
	watchIdle()
}

const now = ref(new Date())
const pad = (n) => String(n).padStart(2, '0')
const issuedOn = computed(() => {
	const d = issuedAt.value
	return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} · ${pad(d.getHours())}:${pad(d.getMinutes())}`
})
const clock = computed(() => `${pad(now.value.getHours())}:${pad(now.value.getMinutes())}`)
const clockTimer = setInterval(() => {
	now.value = new Date()
}, 20000)

onBeforeUnmount(() => {
	polling.stop()
	clearInterval(clockTimer)
	clearInterval(countdown)
	clearTimeout(idle)
})
</script>

<template>
	<div class="t-page" @pointerdown="watchIdle">
		<div class="t-root">
			<div class="screen totem">
				<template v-if="step === 'home'">
					<h1 class="t-head">
						Selecciona la unidad a la que acudes.
					</h1>
					<div class="t-bars">
						<NcButton
							v-for="s in shown"
							:key="s.id"
							size="large"
							alignment="start"
							class="t-bar"
							:style="s.isOpen ? { background: s.color, color: readableOn(s.color) } : null"
							:disabled="!s.isOpen"
							@click="choose(s, $event)">
							<span class="name">{{ s.name }}</span><span class="pre">{{ s.prefix }}</span>
							<span v-if="!s.isOpen" class="hours"><Lock />Cerrada. Atiende de {{ s.opens }} a {{ s.closes }}</span>
						</NcButton>
					</div>
					<div v-if="pageCount > 1" class="t-pager">
						<NcButton
							size="large"
							class="t-pagebtn"
							:disabled="currentPage === 0"
							@click="turnPage(currentPage - 1)">
							Anterior
						</NcButton>
						<NcButton
							size="large"
							class="t-pagebtn"
							:disabled="currentPage >= pageCount - 1"
							@click="turnPage(currentPage + 1)">
							Siguiente
						</NcButton>
					</div>
					<div class="t-foot">
						<span>{{ establishment }}</span><span>{{ clock }}</span>
					</div>
				</template>
				<template v-else-if="step === 'question'">
					<header class="t-band" :style="{ background: servicio.color, color: readableOn(servicio.color) }">
						<span>{{ servicio.name }}</span>
						<NcButton
							size="large"
							variant="tertiary"
							class="t-back"
							@click="goHome">
							‹ Volver
						</NcButton>
					</header>
					<div v-if="problem" class="t-error" role="alert">
						<p>{{ problem }}</p>
						<NcButton size="large" class="t-choice" @click="goHome">
							Volver al inicio
						</NcButton>
					</div>
					<div v-if="!problem" class="t-q">
						¿Tienes 60 años o más, una discapacidad o cuidas a una persona con discapacidad?
					</div>
					<div v-if="!problem" class="t-choices">
						<NcButton
							size="large"
							variant="primary"
							alignment="start"
							class="t-choice"
							:disabled="issuing"
							@click="answer(true, $event)">
							Sí
						</NcButton>
						<NcButton
							size="large"
							alignment="start"
							class="t-choice"
							:disabled="issuing"
							@click="answer(false, $event)">
							No
						</NcButton>
					</div>
				</template>
				<main v-else-if="step === 'ticket'" class="t-ticket" :style="{ background: servicio.color, color: readableOn(servicio.color) }">
					<div v-if="ticket.printed !== false" class="lbl">
						Tu turno
					</div>
					<div class="num">
						{{ ticket.label }}
					</div>
					<div class="srv">
						{{ ticket.servicio }}
					</div>
					<div v-if="ticket.preferente" class="t-chip">
						Atención preferente
					</div>
					<div v-if="ticket.printed === false" class="t-chip">
						No se pudo imprimir
					</div>
					<div class="inst">
						{{ ticket.printed === false ? 'Acércate a SOME.' : 'Retira tu ticket impreso y espera tu llamado en la sala de espera.' }}
					</div>
					<div class="cnt">
						Volviendo al inicio en {{ left }} s
					</div>
				</main>
				<div v-if="offline" class="t-offline" role="alert">
					<h3>Sin conexión</h3>
					<p>Acércate a SOME.</p>
					<p class="dot">
						Reintentando…
					</p>
				</div>
			</div>
		</div>
		<div v-if="ticket && browserPrints" class="paper">
			<div class="est">
				{{ establishment }}
			</div>
			<div class="big">
				{{ ticket.label }}
			</div>
			<div class="srv">
				{{ ticket.servicio }}
			</div>
			<div v-if="ticket.preferente" class="pref">
				ATENCIÓN PREFERENTE
			</div>
			<hr>
			<div class="fine">
				{{ issuedOn }}
			</div>
			<div class="fine">
				Espera tu llamado en la sala de espera. Mira la pantalla y escucha el aviso.
			</div>
		</div>
	</div>
</template>

<style>
/* The totem page takes its colours from Nextcloud's variables and its fonts from the theme: body text through
   --font-face, headings through the theme's heading font. A unidad's colour is data, set on its bar, band and ticket.
   A button is an NcButton; its rules sit under .t-page .totem, so they win over NcButton's own sizes.
   The totem page: portrait is designed at 1080x1920 and landscape at 1920x1080 (docs/mockups/index.html,
   ADR 0006). Every size is calc(N * var(--k)), one design pixel fitted to the container, so the screen
   fills any display; the layout switches on the container's aspect ratio, never on a pixel width. */
html, body { margin: 0; }
.t-page *, .t-page *::before, .t-page *::after { box-sizing: border-box; }
/* Fixed over everything: Nextcloud's base layout wraps the page in its own padded, themed container. */
.t-page .t-root { position: fixed; inset: 0; z-index: 10000; container: scr / size; }
.t-page .screen { width: 100%; height: 100%; }
.t-page .totem { --k: min(100cqw / 1080, 100cqh / 1920); background: var(--color-main-background); color: var(--color-main-text); display: flex; flex-direction: column; position: relative; overflow: hidden; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
.t-page .t-head { margin: 0; padding: calc(64 * var(--k)) calc(72 * var(--k)) calc(36 * var(--k)); font-size: calc(72 * var(--k)); font-weight: 700; line-height: 1.1; }
.t-page .t-bars { flex: 1; display: flex; flex-direction: column; gap: calc(14 * var(--k)); padding: 0 calc(40 * var(--k)); min-height: 0; }
.t-page .totem .t-bar { flex: 1; width: auto; line-height: 1.05; border: 0; padding: 0 calc(56 * var(--k)); font: inherit; font-size: calc(72 * var(--k)); font-weight: 700; }
.t-page .totem .t-bar .button-vue__text { flex: 1; display: flex; align-items: center; justify-content: space-between; gap: calc(24 * var(--k)); margin: 0; padding: 0; white-space: normal; text-wrap: balance; text-align: start; }
.t-page .t-bar .pre { font-size: calc(52 * var(--k)); font-weight: 400; letter-spacing: .06em; font-variant-numeric: tabular-nums; }
/* A closed unidad: grey instead of its colour, at full strength (NcButton fades a disabled button), its hours on a row
   of their own. The smaller name keeps that row inside the bar on a page of seven. */
.t-page .totem .t-bar:disabled { background: var(--color-background-dark); color: var(--color-main-text); opacity: 1; font-size: calc(48 * var(--k)); }
.t-page .totem .t-bar:disabled .button-vue__text { flex-wrap: wrap; row-gap: 0; line-height: 1.05; }
.t-page .t-bar:disabled .name { flex: 1; }
.t-page .t-bar .hours { flex: 0 0 100%; display: flex; align-items: center; gap: calc(12 * var(--k)); font-size: calc(36 * var(--k)); font-weight: 400; }
.t-page .t-bar .lock-icon svg { width: 1.2em; height: 1.2em; }
.t-page .t-pager { display: flex; gap: calc(14 * var(--k)); padding: calc(14 * var(--k)) calc(40 * var(--k)) 0; }
.t-page .totem .t-pagebtn { flex: 1; font: inherit; font-size: calc(44 * var(--k)); font-weight: 700; min-height: calc(120 * var(--k)); }
.t-page .t-foot { padding: calc(28 * var(--k)) calc(72 * var(--k)) calc(44 * var(--k)); font-size: calc(34 * var(--k)); color: var(--color-text-maxcontrast); display: flex; justify-content: space-between; }
.t-page .t-band { padding: calc(36 * var(--k)) calc(72 * var(--k)); display: flex; align-items: center; justify-content: space-between; gap: calc(24 * var(--k)); font-size: calc(64 * var(--k)); font-weight: 700; }
.t-page .totem .t-back { font: inherit; font-size: calc(44 * var(--k)); font-weight: 700; border: calc(4 * var(--k)) solid currentColor; color: inherit; padding: calc(18 * var(--k)) calc(36 * var(--k)); min-height: calc(120 * var(--k)); }
.t-page .t-q { padding: calc(56 * var(--k)) calc(72 * var(--k)) calc(40 * var(--k)); font-size: calc(68 * var(--k)); font-weight: 700; line-height: 1.15; }
.t-page .t-choices { padding: 0 calc(72 * var(--k)) calc(72 * var(--k)); display: flex; flex-direction: column; gap: calc(36 * var(--k)); flex: 1; min-height: 0; }
.t-page .totem .t-choice { flex: 1; width: auto; font: inherit; font-size: calc(76 * var(--k)); font-weight: 700; line-height: 1.1; padding: 0 calc(48 * var(--k)); }
.t-page .t-error { display: flex; flex-direction: column; gap: calc(48 * var(--k)); margin: calc(56 * var(--k)) calc(72 * var(--k)) calc(72 * var(--k)); padding: calc(64 * var(--k)); background: var(--color-main-background); border: calc(8 * var(--k)) solid var(--color-error); color: var(--color-error-text); }
.t-page .t-error p { margin: 0; font-size: calc(68 * var(--k)); font-weight: 700; line-height: 1.15; }
.t-page .totem .t-error .t-choice { flex: none; min-height: calc(160 * var(--k)); }
.t-page .t-ticket { flex: 1; display: flex; flex-direction: column; justify-content: center; padding: calc(72 * var(--k)); gap: calc(28 * var(--k)); }
.t-page .t-ticket .lbl { font-size: calc(64 * var(--k)); }
/* The label sizes fit the widest label, WWWW-G-nnn, set in DejaVu Sans Bold: what --font-face falls back to in a Linux
   browser, the one e2e/responsive.spec.js audits. */
.t-page .t-ticket .num { font-size: calc(112 * var(--k)); font-weight: 700; line-height: 1; letter-spacing: .01em; font-variant-numeric: tabular-nums; white-space: nowrap; }
.t-page .t-ticket .srv { font-size: calc(80 * var(--k)); font-weight: 700; }
.t-page .t-chip { align-self: flex-start; background: var(--color-main-background); color: var(--color-main-text); font-size: calc(52 * var(--k)); font-weight: 700; padding: calc(10 * var(--k)) calc(28 * var(--k)); }
.t-page .t-ticket .inst { font-size: calc(56 * var(--k)); line-height: 1.25; max-width: 24ch; }
.t-page .t-ticket .cnt { font-size: calc(44 * var(--k)); }
.t-page .t-offline { position: absolute; inset: 0; z-index: 1; background: var(--color-main-background); color: var(--color-main-text); display: flex; flex-direction: column; justify-content: center; gap: calc(36 * var(--k)); padding: calc(96 * var(--k)); }
.t-page .t-offline h3 { margin: 0; font-size: calc(120 * var(--k)); line-height: 1.05; }
.t-page .t-offline p { margin: 0; font-size: calc(60 * var(--k)); line-height: 1.25; }
.t-page .t-offline .dot { font-size: calc(44 * var(--k)); color: var(--color-text-maxcontrast); }
@container scr (aspect-ratio > 1) {
	.t-page .totem { --k: min(100cqw / 1920, 100cqh / 1080); }
	.t-page .t-head { padding: calc(32 * var(--k)) calc(64 * var(--k)) calc(8 * var(--k)); font-size: calc(60 * var(--k)); }
	.t-page .t-bars { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: 1fr; gap: calc(16 * var(--k)); padding: 0 calc(40 * var(--k)); }
	.t-page .totem .t-bar { font-size: calc(54 * var(--k)); padding: 0 calc(40 * var(--k)); }
	.t-page .t-bar:last-child:nth-child(odd) { grid-column: 1 / -1; }
	.t-page .t-bar .pre { font-size: calc(40 * var(--k)); }
	.t-page .t-pager { padding: calc(10 * var(--k)) calc(40 * var(--k)) 0; }
	.t-page .totem .t-pagebtn { font-size: calc(36 * var(--k)); min-height: calc(96 * var(--k)); }
	.t-page .t-foot { padding: calc(14 * var(--k)) calc(64 * var(--k)) calc(22 * var(--k)); font-size: calc(28 * var(--k)); }
	.t-page .t-band { padding: calc(20 * var(--k)) calc(64 * var(--k)); font-size: calc(52 * var(--k)); }
	.t-page .totem .t-back { font-size: calc(36 * var(--k)); min-height: calc(96 * var(--k)); padding: calc(10 * var(--k)) calc(28 * var(--k)); }
	.t-page .t-q { padding: calc(32 * var(--k)) calc(64 * var(--k)) calc(24 * var(--k)); font-size: calc(54 * var(--k)); }
	.t-page .t-choices { flex-direction: row; padding: 0 calc(64 * var(--k)) calc(48 * var(--k)); gap: calc(32 * var(--k)); }
	.t-page .totem .t-choice { font-size: calc(60 * var(--k)); padding: 0 calc(40 * var(--k)); }
	.t-page .t-error { margin: calc(32 * var(--k)) calc(64 * var(--k)) calc(48 * var(--k)); padding: calc(40 * var(--k)); gap: calc(32 * var(--k)); }
	.t-page .t-error p { font-size: calc(54 * var(--k)); }
	.t-page .totem .t-error .t-choice { min-height: calc(120 * var(--k)); }
	.t-page .t-ticket { padding: calc(40 * var(--k)) calc(96 * var(--k)); gap: calc(14 * var(--k)); }
	.t-page .t-ticket .lbl { font-size: calc(48 * var(--k)); }
	.t-page .t-ticket .num { font-size: calc(204 * var(--k)); }
	.t-page .t-ticket .srv { font-size: calc(64 * var(--k)); }
	.t-page .t-chip { font-size: calc(42 * var(--k)); }
	.t-page .t-ticket .inst { font-size: calc(44 * var(--k)); max-width: 40ch; }
	.t-page .t-ticket .cnt { font-size: calc(36 * var(--k)); }
	.t-page .t-offline { padding: calc(80 * var(--k)); }
	.t-page .t-offline h3 { font-size: calc(110 * var(--k)); }
	.t-page .t-offline p { font-size: calc(52 * var(--k)); }
}

/* The paper ticket exists only for the printer: the 80 mm roll, designed at 384 units wide (--p is one unit). A
   thermal roll prints black on white whatever the theme, so the paper keeps those two colours: each is the fallback
   of a variable that neither Nextcloud nor this app sets (--paper-background, --paper-text), the form the shared
   style check reads as a colour kept as a var() fallback. */
.paper { display: none; }
@page { size: 80mm auto; margin: 0; }
@media print {
	html, body { background: var(--paper-background, white); }
	.t-root { display: none; }
	.paper { display: flex; --p: calc(80mm / 384); width: 80mm; background: var(--paper-background, white); color: var(--paper-text, black); text-align: center; padding: calc(28 * var(--p)) calc(22 * var(--p)); flex-direction: column; align-items: center; gap: calc(10 * var(--p)); }
	.paper .est { font-size: calc(18 * var(--p)); }
	.paper .big { font-size: calc(66 * var(--p)); font-weight: 700; line-height: 1; margin-top: calc(12 * var(--p)); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.paper .srv { font-size: calc(34 * var(--p)); font-weight: 700; }
	.paper .pref { border: calc(3 * var(--p)) solid currentColor; padding: calc(4 * var(--p)) calc(14 * var(--p)); font-size: calc(22 * var(--p)); font-weight: 700; }
	.paper hr { width: 100%; border: 0; border-top: calc(2 * var(--p)) dashed currentColor; margin: calc(10 * var(--p)) 0; }
	.paper .fine { font-size: calc(18 * var(--p)); }
}
</style>
