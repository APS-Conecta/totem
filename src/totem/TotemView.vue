<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script setup>
import { loadState } from '@nextcloud/initial-state'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import HandHeart from 'vue-material-design-icons/HandHeart.vue'
import HumanCane from 'vue-material-design-icons/HumanCane.vue'
import MonitorEye from 'vue-material-design-icons/MonitorEye.vue'
import SeatOutline from 'vue-material-design-icons/SeatOutline.vue'
import TicketConfirmationOutline from 'vue-material-design-icons/TicketConfirmationOutline.vue'
import WheelchairAccessibility from 'vue-material-design-icons/WheelchairAccessibility.vue'
import ScreenHeader from './ScreenHeader.vue'
import ServicioCard from './ServicioCard.vue'
import { issueTurno, messageFrom, publicServicios, warnError } from '../api.js'
import { Spinner } from '../aps/spinner.js'
import { readableOn } from '../lib/color.js'
import { poll } from '../lib/poll.js'
import { vFit } from './fit.js'

/** Who the preferente question is about: a drawing and its word each. */
const REASONS = [[HumanCane, '60 años o más'], [WheelchairAccessibility, 'Discapacidad'], [HandHeart, 'Cuidas a alguien']]
/** What to do with a printed ticket: a drawing and its words each. */
const NEXT = [[TicketConfirmationOutline, 'Guarda tu ticket'], [SeatOutline, 'Espera en la sala'], [MonitorEye, 'Mira la pantalla']]
const ANSWERS = [
	{ word: 'Sí', preferente: true, meaning: 'Atención preferente' },
	{ word: 'No', preferente: false, meaning: 'Atención general' },
]

/** The seconds the ticket's screen stays before it goes home. */
const TICKET_SECONDS = 8

const establishment = loadState('totem', 'establishment', 'CESFAM')
// The totem this page is (its own address), or null for the default kiosk: its unidades and its printer.
const slug = loadState('totem', 'slug', null)
const servicios = ref([])
// Whether the server has given its list: until then, no servicio on screen does not mean there is none.
const listed = ref(false)
const offline = ref(false)
const step = ref('home')
const servicio = ref(null)
const ticket = ref(null)
const issuedAt = ref(new Date())
const left = ref(0)
const issuing = ref(false)
// The answer of the patient on the question whose turno is on its way (`preferente`), else null.
const answered = ref(null)
const problem = ref('')
let countdown = null
let idle = null

/** True when this ticket is for the browser to print: the totem has no network printer (`printed` is null). */
const browserPrints = computed(() => ticket.value !== null && (ticket.value.printed ?? null) === null)

/** What the patient does with the ticket, on the slip and in the live region. */
const advice = computed(() => ticket.value?.printed === false ? 'No se pudo imprimir. Acércate a SOME.' : 'Retira tu ticket y espera tu llamado.')
/** What a screen reader says: the ticket while its screen is up, else nothing. */
const spoken = computed(() => step.value === 'ticket'
	? [ticket.value.label, ticket.value.preferente && 'Atención preferente', advice.value].filter(Boolean).join('. ')
	: '')

const PAGE_SIZE = 6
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
			listed.value = true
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
// on Sí or No after a servicio card, on «Terminar» after an answer, on a servicio card after a way home. Taps on them
// are ignored this long after the tap that opened their screen. Both ends are click events' own time stamps: the time each tap happened on the
// page's monotonic performance timeline, however late its handler runs and whatever the wall clock does.
const DOUBLE_TAP_MS = 500
let screenShownAt = -Infinity
const tooSoon = (event) => event.timeStamp - screenShownAt < DOUBLE_TAP_MS

// A screen comes into view by a tap, or with nobody tapping (a timer, a turno arriving, the offline notice clearing):
// then its window starts now, on the same timeline.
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
	answered.value = null
	startWindow(event)
}

/**
 * «Terminar»: home before the ticket's seconds are over.
 *
 * @param event
 */
function finish(event) {
	if (!tooSoon(event)) {
		goHome(event)
	}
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
	answered.value = preferente
	const chosen = servicio.value // the patient may leave the question before the answer arrives
	const asked = departures
	// Its card in the list on screen: a list that arrives before the answer brings the server's own count.
	const card = servicios.value.find(({ id }) => id === chosen.id)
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
		answered.value = null
	}
	if (card) {
		card.waiting += 1
	}
	clearTimeout(idle) // the ticket screen has its own countdown
	issuedAt.value = new Date()
	servicio.value = chosen
	step.value = 'ticket'
	startWindow()
	left.value = TICKET_SECONDS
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

const empty = computed(() => listed.value && servicios.value.length === 0)
const title = computed(() => {
	if (offline.value || step.value === 'ticket') {
		return ''
	}
	if (step.value === 'question') {
		return servicio.value.name
	}
	return empty.value ? 'Bienvenido' : 'Toca la unidad a la que vienes'
})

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
				<!-- Mounted for the life of the page: a screen reader announces a change in a live region it already knows. -->
				<div class="t-sr" role="status">
					{{ spoken }}
				</div>
				<ScreenHeader
					:establishment="establishment"
					:title="title"
					:step="offline ? -1 : ['home', 'question', 'ticket'].indexOf(step)">
					<NcButton
						v-if="step === 'question' && !problem && !offline"
						size="large"
						variant="tertiary"
						class="t-back"
						@click="goHome">
						‹ Volver
					</NcButton>
					<time v-else>{{ clock }}</time>
				</ScreenHeader>
				<div v-if="offline" class="t-msg" role="alert">
					<h2>Sin conexión</h2>
					<p>Acércate a SOME.</p>
					<p class="dot">
						Reintentando…
					</p>
				</div>
				<template v-else-if="step === 'home'">
					<div v-if="empty" class="t-msg">
						<h2>Aún no hay unidades</h2>
						<p>Agrégalas en Tótem, Unidades y ventanillas.</p>
					</div>
					<div v-else class="t-cards">
						<ServicioCard
							v-for="s in shown"
							:key="s.id"
							:servicio="s"
							:count="shown.length"
							@click="choose(s, $event)" />
					</div>
					<div v-if="pageCount > 1" class="t-pager">
						<NcButton
							size="large"
							class="t-btn"
							:disabled="currentPage === 0"
							@click="turnPage(currentPage - 1)">
							Anterior
						</NcButton>
						<span>Página {{ currentPage + 1 }} de {{ pageCount }}</span>
						<NcButton
							size="large"
							class="t-btn"
							:disabled="currentPage >= pageCount - 1"
							@click="turnPage(currentPage + 1)">
							Siguiente
						</NcButton>
					</div>
				</template>
				<div v-else-if="problem" class="t-msg" role="alert">
					<p>{{ problem }}</p>
					<NcButton size="large" class="t-btn" @click="goHome">
						Volver al inicio
					</NcButton>
				</div>
				<div v-else-if="step === 'question'" class="t-ask">
					<div>
						<h2 v-fit class="t-q">
							¿Tienes 60 años o más, una discapacidad o cuidas a una persona con discapacidad?
						</h2>
					</div>
					<ul class="t-why">
						<li v-for="[drawing, word] in REASONS" :key="word">
							<component :is="drawing" />{{ word }}
						</li>
					</ul>
					<div class="t-choices">
						<NcButton
							v-for="{ word, preferente, meaning } in ANSWERS"
							:key="word"
							size="large"
							:variant="preferente ? 'primary' : 'secondary'"
							class="t-choice"
							:aria-label="word"
							:aria-describedby="`t-meaning-${preferente}`"
							:disabled="issuing"
							@click="answer(preferente, $event)">
							<span>{{ word }}</span>
							<span :id="`t-meaning-${preferente}`" class="meaning">{{ meaning }}</span>
							<Spinner v-if="answered === preferente" inButton />
						</NcButton>
					</div>
				</div>
				<div v-else class="t-turn">
					<main class="t-ticket" :style="{ background: servicio.color, color: readableOn(servicio.color) }">
						<div class="room">
							<h1 v-fit>{{ ticket.servicio }}</h1>
						</div>
						<!-- Hidden from a screen reader, which hears it from the live region above. -->
						<div class="slip" aria-hidden="true">
							<div class="turno">
								<span v-if="ticket.printed !== false">Tu turno</span>
								<div class="room">
									<strong v-fit class="num">{{ ticket.label }}</strong>
								</div>
								<span v-if="ticket.preferente" class="chip">Atención preferente</span>
							</div>
							<p :class="{ bad: ticket.printed === false }">
								{{ advice }}
							</p>
						</div>
					</main>
					<ul v-if="ticket.printed !== false" class="t-why">
						<li v-for="[drawing, word] in NEXT" :key="word">
							<component :is="drawing" />{{ word }}
						</li>
					</ul>
					<NcButton size="large" class="t-btn t-end" @click="finish">
						<!-- Full for the first of its seconds, empty when the last one is over. -->
						<span class="left" :style="{ '--left': (left - 1) / (TICKET_SECONDS - 1) }" />Terminar
					</NcButton>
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
   --font-face, headings through the theme's heading font. A unidad's colour is data, set on its card's block and
   its ticket. A button is an NcButton; its rules sit under .t-page .totem, so they win over NcButton's own sizes.
   The totem page: portrait is designed at 1080x1920 and landscape at 1920x1080 (docs/mockups/redesign.html,
   ADR 0006). Every size is calc(N * var(--k)), one design pixel fitted to the container, so the screen
   fills any display; the layout switches on the container's aspect ratio, never on a pixel width. */
html, body { margin: 0; }
.t-page *, .t-page *::before, .t-page *::after { box-sizing: border-box; }
/* Fixed over everything: Nextcloud's base layout wraps the page in its own padded, themed container. */
.t-page .t-root { position: fixed; inset: 0; z-index: 10000; container: scr / size; }
.t-page .t-sr { position: absolute; width: calc(1 * var(--k)); height: calc(1 * var(--k)); overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.t-page .screen { width: 100%; height: 100%; }
.t-page .totem { --k: min(100cqw / 1080, 100cqh / 1920); background: color-mix(in srgb, var(--color-primary-element-light) 25%, var(--color-main-background)); color: var(--color-main-text); display: flex; flex-direction: column; position: relative; overflow: hidden; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
.t-page .t-cards { flex: 1; min-height: 0; display: grid; grid-auto-rows: minmax(0, 1fr); gap: calc(26 * var(--k)); padding: calc(40 * var(--k)) calc(48 * var(--k)); }
.t-page .t-pager { flex: none; display: flex; align-items: center; justify-content: space-between; gap: calc(24 * var(--k)); padding: 0 calc(48 * var(--k)) calc(40 * var(--k)); color: var(--color-text-maxcontrast); font-size: calc(38 * var(--k)); font-weight: 700; }
.t-page .totem .t-btn { min-height: calc(124 * var(--k)); padding: 0 calc(52 * var(--k)); background: var(--color-main-background); color: var(--color-main-text); border: calc(4 * var(--k)) solid var(--color-primary-element); border-radius: calc(24 * var(--k)); font: inherit; font-size: calc(44 * var(--k)); }
.t-page .totem .t-btn .button-vue__text, .t-page .totem .t-back .button-vue__text { font-weight: 700; }
.t-page .t-head .button-vue.t-back { flex: none; min-height: calc(110 * var(--k)); padding: 0 calc(52 * var(--k)); background: none; color: inherit; border: calc(4 * var(--k)) solid currentColor; border-radius: calc(24 * var(--k)); font: inherit; font-size: calc(44 * var(--k)); }
/* The question: its text, the drawings and the answers in rows. The text takes at most --ask, and less when it is taller
   than the room the drawings leave it (fit.js). */
.t-page .t-ask { --ask: 68; flex: 1; min-height: 0; display: grid; grid-template: auto auto minmax(0, 1fr) / minmax(0, 1fr); gap: calc(36 * var(--k)); padding: calc(48 * var(--k)); line-height: 1.12; }
.t-page .t-q { margin: 0; font-size: calc(min(var(--f), var(--ask)) * var(--k)); font-weight: 700; line-height: inherit; }
.t-page .t-why { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: calc(20 * var(--k)); margin: 0; padding: 0; list-style: none; font-size: calc(34 * var(--k)); font-weight: 700; text-align: center; }
.t-page .t-why li { padding: calc(26 * var(--k)) calc(12 * var(--k)); background: var(--color-primary-element-light); color: var(--color-primary-element-light-text); border-radius: calc(26 * var(--k)); }
.t-page .t-why svg { display: block; width: calc(104 * var(--k)); height: calc(104 * var(--k)); margin: 0 auto calc(10 * var(--k)); }
/* Two equal answers. Neither changes under a pointer, as this rule ties with NcButton's hover and comes after it: on a
   touch screen the hover stays where the last tap was. */
.t-page .t-choices { display: grid; grid-auto-rows: minmax(0, 1fr); gap: calc(28 * var(--k)); min-height: 0; }
.t-page .t-choice { --back: var(--color-main-background); --ink: var(--color-main-text); --word: 150; }
.t-page .t-choice.button-vue--primary { --back: var(--color-primary-element); --ink: var(--color-primary-element-text); }
.t-page .t-choices .button-vue.t-choice { flex-direction: column; align-items: flex-start; justify-content: center; gap: calc(14 * var(--k)); width: auto; min-height: 0; padding: 0 calc(64 * var(--k)); background: var(--back); color: var(--ink); border: calc(8 * var(--k)) solid var(--color-primary-element); border-radius: calc(36 * var(--k)); font: inherit; font-size: calc(var(--word) * var(--k)); font-weight: 900; line-height: 1; text-align: start; }
/* The answer lays its parts out itself, not NcButton's wrappers. */
.t-page .t-choice :is(.button-vue__wrapper, .button-vue__text) { display: contents; white-space: normal; font-weight: inherit; }
.t-page .t-choice .meaning { font-size: calc(50 * var(--k)); font-weight: 700; }
.t-page .t-choice .loading-icon { position: absolute; inset-block: 0; inset-inline-end: calc(64 * var(--k)); --color-loading-light: color-mix(in srgb, currentColor 38%, transparent); --color-loading-dark: currentColor; }
.t-page .t-choice .loading-icon svg { width: calc(90 * var(--k)); height: calc(90 * var(--k)); }
/* The turno: the paper ticket on the primary colour's tint, what to do next, and «Terminar». The ticket is the unidad's
   colour behind the name and a white slip under it. The name and the number take the largest size that fits (fit.js),
   so their rooms get their height from here. */
.t-page .t-turn { flex: 1; min-height: 0; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); grid-auto-rows: auto; gap: calc(40 * var(--k)); padding: calc(48 * var(--k)); background: var(--color-primary-element-light); line-height: 1.12; }
.t-page .t-turn .t-why li { background: var(--color-main-background); }
.t-page .t-ticket { display: grid; grid-template: 22% minmax(0, 1fr) / minmax(0, 1fr); min-height: 0; overflow: hidden; border-radius: calc(40 * var(--k)); text-align: center; }
.t-page .t-ticket .room { display: flex; flex-direction: column; justify-content: center; min-width: 0; min-height: 0; }
.t-page .t-ticket > .room { margin: calc(24 * var(--k)) calc(48 * var(--k)); }
.t-page .t-ticket h1 { margin: 0; color: inherit; font-size: calc(min(var(--f), 84) * var(--k)); font-weight: 700; line-height: inherit; text-wrap: balance; }
.t-page .t-ticket .slip { --stub: 36%; position: relative; display: grid; grid-template: minmax(0, 1fr) var(--stub) / minmax(0, 1fr); min-height: 0; background: var(--color-main-background); }
.t-page .t-ticket .turno { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(26 * var(--k)); min-height: 0; padding: 0 calc(32 * var(--k)); color: var(--color-text-maxcontrast); font-size: calc(52 * var(--k)); font-weight: 700; }
.t-page .t-ticket .turno .room { flex: 0 1 calc(210 * var(--k)); align-self: stretch; }
.t-page .t-ticket .num { color: var(--color-main-text); font-size: calc(var(--f) * var(--k)); font-weight: 900; line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }
.t-page .t-ticket .chip { padding: calc(8 * var(--k)) calc(34 * var(--k)); border: calc(4 * var(--k)) solid currentColor; border-radius: calc(60 * var(--k)); color: var(--color-primary-element-light-text); font-size: calc(42 * var(--k)); white-space: nowrap; }
.t-page .t-ticket p { display: grid; place-items: center; margin: 0; padding: 0 calc(60 * var(--k)); border-top: calc(5 * var(--k)) dashed var(--color-border-dark); color: var(--color-main-text); font-size: calc(46 * var(--k)); font-weight: 700; line-height: 1.25; }
/* The notches at the ends of the dashed line, where the stub tears off: they show the ground behind the ticket. */
.t-page .t-ticket .slip::before, .t-page .t-ticket .slip::after { content: ""; position: absolute; bottom: calc(var(--stub) - 36 * var(--k)); inset-inline-start: calc(-34 * var(--k)); width: calc(68 * var(--k)); height: calc(68 * var(--k)); border-radius: 50%; background: var(--color-primary-element-light); }
.t-page .t-ticket .slip::after { inset-inline: auto calc(-34 * var(--k)); }
.t-page .t-ticket .bad { color: var(--color-error-text); font-size: calc(64 * var(--k)); }
.t-page .totem .t-end { width: auto; isolation: isolate; overflow: hidden; min-height: calc(150 * var(--k)); font-size: calc(54 * var(--k)); }
.t-page .t-end .left { position: absolute; inset: 0; z-index: -1; background: color-mix(in srgb, var(--color-primary-element) 24%, var(--color-main-background)); transform-origin: left; }
@media (prefers-reduced-motion: no-preference) {
	.t-page .t-end .left { transform: scaleX(var(--left)); transition: transform 1s linear; }
}
/* A notice in place of the screen: one sentence and what to do. */
.t-page .t-msg { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(48 * var(--k)); padding: calc(60 * var(--k)); font-size: calc(68 * var(--k)); font-weight: 700; line-height: 1.15; text-align: center; overflow-wrap: anywhere; }
.t-page .t-msg h2 { margin: 0; font-size: calc(120 * var(--k)); line-height: 1.05; }
.t-page .t-msg p { margin: 0; }
.t-page .t-msg .dot { color: var(--color-text-maxcontrast); font-size: calc(44 * var(--k)); }
@container scr (aspect-ratio > 1) {
	.t-page .totem { --k: min(100cqw / 1920, 100cqh / 1080); }
	/* Six columns: three cards to a row, two when they are two or four, and the last two of five share theirs. */
	.t-page .t-cards { grid-template-columns: repeat(6, minmax(0, 1fr)); padding: calc(36 * var(--k)) calc(56 * var(--k)); }
	.t-page .t-card { grid-column: span 2; }
	.t-page .t-card[data-count="1"] { grid-column: 1 / -1; }
	.t-page .t-card:is([data-count="2"], [data-count="4"], [data-count="5"]:nth-child(n + 4)) { grid-column: span 3; }
	.t-page .t-pager { padding: 0 calc(56 * var(--k)) calc(28 * var(--k)); font-size: calc(32 * var(--k)); }
	.t-page .totem .t-btn { min-height: calc(100 * var(--k)); font-size: calc(38 * var(--k)); }
	.t-page .t-head .button-vue.t-back { min-height: calc(96 * var(--k)); font-size: calc(36 * var(--k)); }
	/* The answers stand beside the question and its drawings. */
	.t-page .t-ask { --ask: 80; grid-template: minmax(0, 1fr) auto / minmax(0, 1.1fr) minmax(0, 1fr); gap: calc(32 * var(--k)) calc(48 * var(--k)); padding: calc(40 * var(--k)) calc(56 * var(--k)); }
	.t-page .t-choices { grid-area: 1 / 2 / 3 / 3; }
	.t-page .t-choice { --word: 130; }
	/* What to do next and «Terminar» stand beside the ticket; with nothing to do next, «Terminar» stays under it. */
	.t-page .t-turn { gap: calc(28 * var(--k)) calc(44 * var(--k)); padding: calc(40 * var(--k)) calc(56 * var(--k)); }
	.t-page .t-turn:has(.t-why) { grid-template: minmax(0, 1fr) auto / minmax(0, 1.9fr) minmax(0, 1fr); }
	.t-page .t-turn:has(.t-why) .t-ticket { grid-row: 1 / -1; }
	.t-page .t-ticket { grid-template-rows: 20% minmax(0, 1fr); }
	.t-page .t-ticket .slip { --stub: 30%; }
	.t-page .t-ticket .turno { gap: calc(18 * var(--k)); }
	.t-page .t-turn .t-why { grid-template-columns: minmax(0, 1fr); grid-auto-rows: 1fr; font-size: calc(38 * var(--k)); text-align: start; }
	.t-page .t-turn .t-why li { display: flex; align-items: center; gap: calc(24 * var(--k)); padding: calc(16 * var(--k)) calc(30 * var(--k)); }
	.t-page .t-turn .t-why svg { width: calc(90 * var(--k)); height: calc(90 * var(--k)); margin: 0; }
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
	.paper .srv { max-width: 100%; font-size: calc(34 * var(--p)); font-weight: 700; overflow-wrap: anywhere; }
	.paper .pref { border: calc(3 * var(--p)) solid currentColor; padding: calc(4 * var(--p)) calc(14 * var(--p)); font-size: calc(22 * var(--p)); font-weight: 700; }
	.paper hr { width: 100%; border: 0; border-top: calc(2 * var(--p)) dashed currentColor; margin: calc(10 * var(--p)) 0; }
	.paper .fine { font-size: calc(18 * var(--p)); }
}
</style>
