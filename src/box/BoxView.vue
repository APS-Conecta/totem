<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<NcAppContent>
		<div class="totem-pane totem-box">
			<NcNoteCard v-if="error" type="error">
				{{ error }}
			</NcNoteCard>

			<template v-if="!chosen">
				<NcNoteCard v-if="offline" type="warning">
					{{ OFFLINE }}
				</NcNoteCard>
				<template v-if="overview">
					<PaneHeader title="Elige tu ventanilla" subtitle="Queda recordada en este equipo." />
					<div class="totem-tiles">
						<article
							v-for="servicio in overview.servicios"
							:key="servicio.id"
							class="totem-tile"
							:aria-labelledby="`totem-atender-${servicio.id}`">
							<header :style="{ background: servicio.color, color: readableOn(servicio.color) }">
								<h3 :id="`totem-atender-${servicio.id}`">
									{{ servicio.name }}
								</h3>
							</header>
							<dl class="totem-box__figures">
								<div>
									<dt>En espera</dt>
									<dd>{{ servicio.waiting }}</dd>
								</div>
								<div>
									<dt>Espera más larga</dt>
									<dd>{{ servicio.longestMinutes }} min</dd>
								</div>
							</dl>
							<div class="totem-box__desks">
								<NcButton
									v-for="b in boxesOf(servicio.id)"
									:key="b.id"
									class="totem-box__desk"
									wide
									@click="select(b)">
									{{ b.name }}
									<small :class="{ 'totem-tile__good': !b.holds }">{{ b.holds ? `Atiende ${b.holds}` : 'Libre' }}</small>
								</NcButton>
							</div>
							<WaitingList :waiting="servicio.next" :nextId="servicio.next[0]?.id" />
						</article>
					</div>
				</template>
			</template>

			<template v-else>
				<NcNoteCard v-if="stateOffline" type="warning">
					{{ OFFLINE }}
				</NcNoteCard>

				<PaneHeader :title="chosen.name" :subtitle="view ? view.box.servicios.join(', ') : ''">
					<template #actions>
						<NcButton variant="primary" @click="change">
							<template #icon>
								<SwapHorizontal :size="20" />
							</template>
							Cambiar ventanilla
						</NcButton>
					</template>
				</PaneHeader>

				<div v-if="view" class="totem-box__work">
					<div class="totem-box__column">
						<dl class="totem-box__figures totem-box__figures--day">
							<div v-for="[name, value] in figures" :key="name">
								<dt>{{ name }}</dt>
								<dd>{{ value }}</dd>
							</div>
						</dl>

						<!-- Live: a new turno is announced. The clock is a timer and the minutes are off, so neither is. -->
						<div class="totem-box__turno" role="status" :style="{ '--totem-color': color }">
							<header :style="color && { background: color, color: readableOn(color) }">
								<span>{{ heading }}</span>
								<span v-if="view.current" role="timer">{{ clock }}</span>
							</header>
							<div class="totem-box__shown">
								<template v-if="shown">
									<div class="totem-box__num">
										{{ shown.label }}
									</div>
									<p>
										{{ shown.servicio }} · {{ shown.preferente ? 'Atención preferente' : 'Atención general' }}
										<span v-if="!view.current" aria-live="off">· Espera hace {{ shown.waitedMinutes }} min</span>
									</p>
								</template>
								<p v-if="!view.current">
									{{ shown ? `Por qué: ${view.why}` : view.why }}
								</p>
							</div>
						</div>

						<NcButton
							class="totem-box__primary"
							:variant="primary.variant"
							:disabled="primary.disabled || !!sending"
							wide
							@click="act(primary.action)">
							<template v-if="sending === primary.action" #icon>
								<Spinner label="" inButton />
							</template>
							{{ primary.label }}
						</NcButton>
						<div class="totem-box__secondary">
							<NcButton
								variant="secondary"
								:disabled="!isCalled || !!sending"
								wide
								@click="act('recall')">
								<template #icon>
									<Spinner v-if="sending === 'recall'" label="" inButton />
									<Bullhorn v-else :size="20" />
								</template>
								Llamar de nuevo
							</NcButton>
							<NcButton
								variant="secondary"
								:disabled="!skippable || !!sending"
								wide
								@click="act('skip', { turnoId: skippable.id })">
								<template #icon>
									<Spinner v-if="sending === 'skip'" label="" inButton />
									<SkipNext v-else :size="20" />
								</template>
								Saltar
							</NcButton>
							<NcButton
								variant="secondary"
								:disabled="!isCalled || !!sending"
								wide
								@click="act('absent')">
								<template #icon>
									<Spinner v-if="sending === 'absent'" label="" inButton />
									<AccountOff v-else :size="20" />
								</template>
								No se presentó
							</NcButton>
						</div>
					</div>

					<div class="totem-box__column">
						<section class="totem-box__panel totem-box__panel--queue" aria-labelledby="totem-box-queue">
							<header>
								<h3 id="totem-box-queue">
									En espera
								</h3>
								<small>{{ preferentes }} preferente · {{ view.waiting.length - preferentes }} general</small>
							</header>
							<WaitingList :waiting="view.waiting" :nextId="nextId" />
						</section>
						<section class="totem-box__panel totem-box__panel--skipped" aria-labelledby="totem-box-skipped">
							<h3 id="totem-box-skipped">
								Saltados
							</h3>
							<ul v-if="view.skipped.length" class="totem-box__skipped">
								<li v-for="turno in view.skipped" :key="turno.id">
									<span>
										{{ turno.label }}
										<small>Saltado hace {{ turno.skippedMinutes }} min</small>
									</span>
									<NcButton
										variant="secondary"
										:disabled="!!view.current || !!sending"
										:aria-label="`Llamar ${turno.label}`"
										@click="act('call', { turnoId: turno.id }, turno.id)">
										<template #icon>
											<Spinner v-if="sending === turno.id" label="" inButton />
											<Bullhorn v-else :size="20" />
										</template>
										Llamar
									</NcButton>
								</li>
							</ul>
							<p>{{ skippedNote }}</p>
						</section>
						<section class="totem-box__panel" aria-labelledby="totem-box-last">
							<h3 id="totem-box-last">
								Tus últimos turnos
							</h3>
							<ul v-if="view.last.length" class="totem-box__last">
								<li v-for="turno in view.last" :key="turno.id">
									{{ turno.label }}
									<small>{{ turno.estado === 'completed' ? 'Atendido' : 'No se presentó' }}</small>
								</li>
							</ul>
							<p v-else>
								Aún no hay.
							</p>
						</section>
					</div>
				</div>
			</template>
		</div>
	</NcAppContent>
</template>

<script>
import NcAppContent from '@nextcloud/vue/components/NcAppContent'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import AccountOff from 'vue-material-design-icons/AccountOff.vue'
import Bullhorn from 'vue-material-design-icons/Bullhorn.vue'
import SkipNext from 'vue-material-design-icons/SkipNext.vue'
import SwapHorizontal from 'vue-material-design-icons/SwapHorizontal.vue'
import PaneHeader from '../staff/PaneHeader.vue'
import WaitingList from './WaitingList.vue'
import { box, messageFrom, warnError } from '../api.js'
import { Spinner } from '../aps/spinner.js'
import { readableOn } from '../lib/color.js'
import { poll } from '../lib/poll.js'

const STORAGE_KEY = 'totem.box'
const OFFLINE = 'Sin conexión con el servidor. Reintentando…'

/**
 * Per-viewer convenience only: storage can be blocked, so every access is guarded.
 *
 * @param id
 */
function remember(id) {
	try {
		if (id === null) {
			localStorage.removeItem(STORAGE_KEY)
		} else { localStorage.setItem(STORAGE_KEY, String(id)) }
	} catch { /* the page works without it */ }
}

/**
 *
 */
function remembered() {
	try {
		return localStorage.getItem(STORAGE_KEY)
	} catch {
		return null
	}
}

export default {
	name: 'BoxView',
	components: { AccountOff, Bullhorn, NcAppContent, NcButton, NcNoteCard, PaneHeader, SkipNext, Spinner, SwapHorizontal, WaitingList },
	props: {
		/** The queues and the ventanillas (GET /console/boxes); null until the first answer. */
		overview: { type: Object, default: null },
		/** Whether the overview is not being answered. */
		offline: { type: Boolean, default: false },
	},

	emits: ['refresh'],
	data() {
		// `sending` is the pressed button whose action the server has not answered yet.
		return { OFFLINE, chosen: null, view: null, now: Date.now(), sending: null, error: '', stateOffline: false }
	},

	computed: {
		isCalled() {
			return this.view?.current?.estado === 'called'
		},

		/** The turno on the page: the one held, else the one the server calls next. */
		shown() {
			return this.view.current ?? this.view.next
		},

		/** The turno «Saltar» sets aside: the one called or, with the ventanilla free, the next one. */
		skippable() {
			return this.view.current && !this.isCalled ? null : this.shown
		},

		skippedNote() {
			if (this.view.skipped.length === 0) {
				return 'Aquí quedan los turnos que saltes, para llamarlos después.'
			}
			return this.view.current ? 'Podrás llamarlos al terminar el turno actual.' : 'Llámalos cuando la persona vuelva.'
		},

		heading() {
			if (this.view.current) {
				return this.isCalled ? 'Llamado' : 'En atención'
			}
			return this.shown ? 'Siguiente' : 'Sin turnos'
		},

		/** The turno's colour, else that of the ventanilla's own unidad. */
		color() {
			return this.shown?.color ?? this.overview.servicios.find((s) => s.id === this.chosen.servicioIds[0])?.color
		},

		/** The queue comes oldest first. */
		figures() {
			return [
				['En espera', this.view.waiting.length],
				['Espera más larga', `${this.view.waiting[0]?.waitedMinutes ?? 0} min`],
				['Atendidos hoy', this.view.atendidos],
				['No se presentó', this.view.noShow],
			]
		},

		preferentes() {
			return this.view.waiting.filter((t) => t.preferente).length
		},

		/** The one big button: its label, look and availability follow the estado. */
		primary() {
			const current = this.view.current
			if (!current) {
				return this.view.next
					? { action: 'call', label: 'Llamar siguiente', variant: 'primary', disabled: false }
					: { action: 'call', label: 'No hay turnos en espera', variant: 'primary', disabled: true }
			}
			return current.estado === 'called'
				? { action: 'start', label: 'Iniciar atención', variant: 'primary', disabled: false }
				: { action: 'finish', label: 'Finalizar atención', variant: 'success', disabled: false }
		},

		/** SIGUIENTE marks the server's pick, and only while nothing is held. */
		nextId() {
			return this.view.current ? null : (this.view.next?.id ?? null)
		},

		clock() {
			const seconds = Math.max(0, Math.floor(this.now / 1000) - this.view.current.since)
			return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')
		},
	},

	watch: {
		overview: {
			immediate: true,
			handler(overview, before) {
				if (this.chosen && !overview.boxes.some((b) => b.id === this.chosen.id)) {
					this.leave() // deleted meanwhile
				} else if (overview && !before) {
					const stored = overview.boxes.find((b) => String(b.id) === remembered())
					if (stored) {
						this.select(stored)
					}
				}
			},
		},
	},

	mounted() {
		this.ticker = setInterval(() => {
			this.now = Date.now()
		}, 1000)
	},

	beforeUnmount() {
		this.stopPolling()
		clearInterval(this.ticker)
	},

	methods: {
		readableOn,

		/**
		 * The ventanillas that belong to the unidad: it is the first of their servicioIds.
		 *
		 * @param servicioId
		 */
		boxesOf(servicioId) {
			return this.overview.boxes.filter((b) => b.servicioIds[0] === servicioId)
		},

		select(found) {
			this.chosen = found
			remember(found.id)
			this.startPolling(found.id)
		},

		/**
		 * @param action
		 * @param body what the action names, for one that names a turno
		 * @param button what tells the pressed button from another that does the same action
		 */
		async act(action, body, button = action) {
			if (this.sending) {
				return
			}
			const id = this.chosen.id
			this.sending = button
			this.error = ''
			try {
				const answer = await box.act(id, action, body)
				if (this.chosen?.id === id) {
					this.show(answer)
				}
				this.$emit('refresh')
			} catch (exception) {
				warnError('box action failed', exception)
				const message = await messageFrom(exception, 'No se pudo completar la acción. Inténtalo de nuevo.')
				if (this.chosen?.id !== id) {
					return
				}
				this.error = message
				// Another box may have taken the turno: show what is true now.
				try {
					const fresh = await box.state(id)
					if (this.chosen?.id === id) {
						this.show(fresh)
					}
				} catch { /* the poll reports a lost connection */ }
			} finally {
				if (this.chosen?.id === id) {
					this.sending = null
				}
			}
		},

		change() {
			this.leave()
			this.$emit('refresh')
		},

		leave() {
			this.stopPolling()
			this.chosen = null
			this.view = null
			this.stateOffline = false
			this.sending = null
			this.error = ''
		},

		show(state) {
			this.now = Date.now()
			this.view = state
		},

		startPolling(id) {
			this.stopPolling()
			this.poller = poll({
				load: () => box.state(id),
				onData: (state) => this.show(state),
				onOffline: () => { this.stateOffline = true },
				onOnline: () => { this.stateOffline = false },
				every: 3000,
			})
		},

		stopPolling() {
			this.poller?.stop()
			this.poller = null
		},
	},
}
</script>

<style scoped>
.totem-box__figures {
	display: flex;
	flex-wrap: wrap;
	gap: calc(var(--default-grid-baseline) * 2) calc(var(--default-grid-baseline) * 6);
}

.totem-box__figures > div {
	display: flex;
	flex-direction: column-reverse;
}

/* Nextcloud gives every dt a width. */
.totem-box__figures dt {
	width: auto;
}

.totem-box__figures dd {
	font-size: 2em;
	font-weight: 700;
	line-height: 1.1;
	text-align: start;
	font-variant-numeric: tabular-nums;
}

.totem-box__desks {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
}

.totem-box__desk {
	min-height: calc(var(--default-clickable-area) * 1.5);
}

.totem-box__desk :deep(.button-vue__text) {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	justify-content: space-between;
	gap: 0 calc(var(--default-grid-baseline) * 3);
	width: 100%;
	font-weight: 700;
	white-space: normal;
}

.totem-box__desk small {
	font-size: var(--font-size-small);
	font-weight: normal;
	font-variant-numeric: tabular-nums;
}

/* In a tile every turno is of the same unidad. */
.totem-tile :deep(.totem-waiting__dot) {
	display: none;
}

/* A ventanilla chosen: the turno and its actions, then the queue. The page is as high as the window. */
.totem-box {
	min-height: 100%;
}

.totem-box__work {
	flex: 1;
	display: grid;
	grid-template-columns: minmax(0, 1fr);
	gap: calc(var(--default-grid-baseline) * 5);
}

.totem-box__column {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 3);
	min-width: 0;
}

.totem-box__figures--day {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(8.5em, 1fr));
	gap: 0;
	overflow: hidden;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-container);
}

.totem-box__figures--day > div {
	justify-content: flex-end;
	padding: calc(var(--default-grid-baseline) * 2) calc(var(--default-grid-baseline) * 3);
	/* The line left of the first figure of each row falls outside the box. */
	margin-inline-start: -1px;
	border-inline-start: 1px solid var(--color-border);
}

/* Nextcloud pads every dt and dd, and aligns every dt to the end. */
.totem-box__figures--day :is(dt, dd) {
	margin: 0;
	padding: 0;
	text-align: start;
}

.totem-box__figures--day dt {
	font-size: var(--font-size-small);
	white-space: normal;
	color: var(--color-text-maxcontrast);
}

.totem-box__figures--day dd {
	white-space: nowrap;
}

.totem-box__turno {
	--totem-color: var(--color-border-maxcontrast);
	container-type: inline-size;
	flex: 1;
	display: flex;
	flex-direction: column;
	min-height: 13em;
	overflow: hidden;
	background: color-mix(in srgb, var(--totem-color) 9%, var(--color-main-background));
	border: 2px solid var(--totem-color);
	border-radius: var(--border-radius-container);
}

.totem-box__turno > header {
	display: flex;
	justify-content: space-between;
	gap: calc(var(--default-grid-baseline) * 3);
	padding: calc(var(--default-grid-baseline) * 3) calc(var(--default-grid-baseline) * 5);
	font-size: 1.25em;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.totem-box__shown {
	flex: 1;
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: calc(var(--default-grid-baseline) * 3);
	padding: calc(var(--default-grid-baseline) * 3) calc(var(--default-grid-baseline) * 5);
	font-size: 1.15em;
}

.totem-box__shown p {
	margin: 0;
	max-width: 60ch;
}

/* The largest size at which the widest label, WWWW-G-014, fits a phone. */
.totem-box__num {
	font-size: min(10.5cqw, 10em);
	font-weight: 700;
	line-height: 1;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.totem-box__panel {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 2);
	padding: calc(var(--default-grid-baseline) * 3) calc(var(--default-grid-baseline) * 4);
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-container);
}

.totem-box__panel > header {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	justify-content: space-between;
	gap: 0 calc(var(--default-grid-baseline) * 3);
}

.totem-box__panel h3 {
	margin: 0;
	font-size: 1.15em;
	font-weight: 700;
}

.totem-box__panel :is(p, small) {
	margin: 0;
	font-size: var(--font-size-small);
	font-weight: normal;
	color: var(--color-text-maxcontrast);
}

.totem-box__panel--skipped {
	background: color-mix(in srgb, var(--color-primary-element) 4%, var(--color-main-background));
	border-color: color-mix(in srgb, var(--color-primary-element) 45%, var(--color-main-background));
}

.totem-box__last,
.totem-box__skipped {
	margin: 0;
	padding: 0;
	list-style: none;
}

:is(.totem-box__last, .totem-box__skipped) li {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: calc(var(--default-grid-baseline) * 3);
	min-height: var(--default-clickable-area);
	border-top: 1px solid var(--color-border);
	font-weight: 600;
	font-variant-numeric: tabular-nums;
}

/* The minutes go under the turno. */
.totem-box__skipped li {
	padding-block: var(--default-grid-baseline);
}

.totem-box__skipped small {
	display: block;
}

/* Side by side the queue takes the height the turno leaves it, and scrolls inside; so do many skipped turnos. */
@container (min-width: 50em) {
	.totem-box__work {
		grid-template-columns: minmax(0, 1fr) minmax(19em, 22em);
	}

	.totem-box__panel--queue {
		flex: 1 1 0;
		min-height: 12.5em;
	}

	/* What the window leaves it beside a queue at its least height: nearly two rows on a laptop, nearly four at most. */
	.totem-box__skipped {
		max-height: clamp(6.5em, 100vh - 45em, 13em);
		overflow-y: auto;
	}
}

.totem-box__primary {
	min-height: calc(var(--default-clickable-area) * 2);
	font-size: clamp(1.25em, 3cqw, 2em);
	font-weight: 700;
}

.totem-box__secondary {
	display: flex;
	flex-wrap: wrap;
	gap: calc(var(--default-grid-baseline) * 3);
}

.totem-box__secondary > * {
	flex: 1 1 max-content;
	min-height: calc(var(--default-clickable-area) * 1.5);
	font-size: 1.125em;
}
</style>
