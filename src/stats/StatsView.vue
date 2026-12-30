<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<NcAppContent>
		<div class="totem-pane totem-stats">
			<PaneHeader title="Estadísticas">
				<template #actions>
					<div class="totem-stats__buttons" role="group" aria-label="Período">
						<NcButton
							v-for="option in KINDS"
							:key="option.value"
							:pressed="kind === option.value"
							:variant="kind === option.value ? 'primary' : 'secondary'"
							@click="choose(option.value)">
							{{ option.label }}
						</NcButton>
					</div>

					<div class="totem-stats__when">
						<NcButton aria-label="Período anterior" :disabled="!board" @click="go(board.period.previous)">
							‹
						</NcButton>
						<span class="totem-stats__label" aria-live="polite">{{ board ? label : '' }}</span>
						<NcButton aria-label="Período siguiente" :disabled="!board || board.period.next === null" @click="go(board.period.next)">
							›
						</NcButton>
					</div>

					<div class="totem-stats__buttons">
						<NcButton @click="reload">
							Actualizar
						</NcButton>
						<NcButton v-if="board" variant="primary" :href="csvUrl">
							Descargar CSV
						</NcButton>
					</div>
				</template>
			</PaneHeader>

			<NcNoteCard v-if="error" type="error">
				{{ error }}
			</NcNoteCard>
			<Spinner v-else-if="!board" label="Cargando las estadísticas…" />

			<template v-else>
				<p v-if="isEmpty" class="totem-pane__state" role="status">
					Sin tickets en este período.
				</p>

				<StatsFigures :total="board.total" />

				<section v-if="board.period.kind !== 'day'" class="totem-stats__box" aria-label="Por día">
					<h3>Por día <small>Tickets emitidos</small></h3>
					<StatsChart :groups="[{ rows: dayRows }]" columns />
				</section>

				<div class="totem-stats__cols">
					<section v-if="unidadGroups.length" class="totem-stats__box" aria-label="Por unidad">
						<h3>Por unidad <small>Tickets emitidos</small></h3>
						<StatsChart :groups="unidadGroups" />
					</section>

					<section class="totem-stats__box" aria-label="Detalle">
						<h3>Detalle</h3>

						<h4>Sectores <small>Unidades marcadas como sector</small></h4>
						<StatsTable
							v-if="sectorRows.length"
							caption="Tickets por sector"
							firstHeading="Sector"
							:rows="sectorRows"
							:foot="{ label: 'Total sectores', figure: board.sectores.total }"
							:selectedKey="selectedKey"
							@select="selectedKey = $event" />
						<p v-else class="totem-pane__state">
							Ninguna unidad está marcada como sector. Márcala en Configuración, en Unidades y ventanillas.
						</p>

						<h4>Otras unidades</h4>
						<StatsTable
							v-if="unidadRows.length"
							caption="Tickets por unidad"
							firstHeading="Unidad"
							:rows="unidadRows"
							:foot="{ label: 'Total otras unidades', figure: board.servicios.total }"
							:selectedKey="selectedKey"
							@select="selectedKey = $event" />
						<p v-else class="totem-pane__state">
							No hay otras unidades.
						</p>

						<template v-if="board.period.kind !== 'day'">
							<h4>Días</h4>
							<StatsTable
								caption="Tickets por día"
								firstHeading="Día"
								:rows="dayRows"
								:foot="{ label: 'Total del período', figure: board.total }"
								:selectedKey="selectedKey"
								@select="selectedKey = $event" />
						</template>
					</section>
				</div>
			</template>

			<p class="totem-pane__note">
				Se cuentan tickets, no personas: quien saca dos tickets cuenta dos veces. No se guarda ningún dato personal.
				“Sin atender” son los tickets que quedaron esperando, llamados o en atención al terminar el día, y los que se saltaron sin llamarlos.
			</p>
		</div>
	</NcAppContent>

	<NcAppSidebar
		v-if="selected"
		:key="selected.key"
		:name="selected.label"
		:subname="label"
		@close="selectedKey = null">
		<StatsDetail :figure="selected.figure" />
	</NcAppSidebar>
</template>

<script>
import NcAppContent from '@nextcloud/vue/components/NcAppContent'
import NcAppSidebar from '@nextcloud/vue/components/NcAppSidebar'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import PaneHeader from '../staff/PaneHeader.vue'
import StatsChart from './StatsChart.vue'
import StatsDetail from './StatsDetail.vue'
import StatsFigures from './StatsFigures.vue'
import StatsTable from './StatsTable.vue'
import { messageFrom, stats, warnError } from '../api.js'
import { Spinner } from '../aps/spinner.js'
import { dayLabel, dayTick, periodLabel } from './format.js'

const KINDS = [
	{ value: 'day', label: 'Día' },
	{ value: 'week', label: 'Semana' },
	{ value: 'month', label: 'Mes' },
]

export default {
	name: 'StatsView',
	components: { NcAppContent, NcAppSidebar, NcButton, NcNoteCard, PaneHeader, Spinner, StatsChart, StatsDetail, StatsFigures, StatsTable },
	data() {
		return { KINDS, kind: 'week', board: null, error: '', selectedKey: null }
	},

	computed: {
		label() {
			return periodLabel(this.board.period)
		},

		csvUrl() {
			return stats.csvUrl(this.board.period.kind, this.board.period.from)
		},

		isEmpty() {
			return this.board.total.total.emitidos === 0
		},

		sectorRows() {
			return this.unidadRowsOf(this.board.sectores)
		},

		unidadRows() {
			return this.unidadRowsOf(this.board.servicios)
		},

		/** The bars of the unidades, the sectores apart. */
		unidadGroups() {
			return [{ label: 'Sectores', rows: this.sectorRows }, { label: 'Otras unidades', rows: this.unidadRows }].filter((group) => group.rows.length)
		},

		dayRows() {
			const { days, period } = this.board
			return days.map((d) => ({ key: `d-${d.day}`, label: dayLabel(d.day), tick: dayTick(d.day, period.kind), future: d.day > period.today, figure: d }))
		},

		/** The row whose detail is open: still shown when the new period has it, gone when it has not (a day). */
		selected() {
			if (!this.board) {
				return null
			}
			return [...this.sectorRows, ...this.unidadRows, ...this.dayRows].find((row) => row.key === this.selectedKey && !row.future) ?? null
		},
	},

	mounted() {
		this.load('week', undefined)
	},

	methods: {
		unidadRowsOf(block) {
			return block.rows.map((r) => ({ key: `u-${r.id}`, label: r.name, color: r.color, off: !r.active, figure: r }))
		},

		choose(kind) {
			this.kind = kind
			this.load(kind, undefined)
		},

		go(date) {
			this.load(this.board.period.kind, date)
		},

		reload() {
			this.load(this.kind, this.board ? this.board.period.from : undefined)
		},

		/**
		 * The answer to the latest question is the one shown: an earlier one that arrives late is dropped.
		 *
		 * @param kind
		 * @param date
		 */
		async load(kind, date) {
			const ticket = (this.ticket = (this.ticket ?? 0) + 1)
			try {
				const board = await stats.board(kind, date)
				if (ticket !== this.ticket) {
					return
				}
				this.board = board
				this.error = ''
			} catch (exception) {
				if (ticket !== this.ticket) {
					return
				}
				warnError('statistics failed', exception)
				this.board = null
				this.error = await messageFrom(exception, 'No se pudieron cargar las estadísticas. Revisa la conexión e inténtalo de nuevo.')
			}
		},
	},
}
</script>

<style scoped>
/* While it waits the view fills the window, so the spinner is in the middle of what the title and the note leave. */
.totem-stats:has(> .loading-icon) {
	min-height: 100%;
}

.totem-stats > .loading-icon {
	flex: 1;
}

.totem-stats__buttons,
.totem-stats__when {
	display: inline-flex;
	align-items: center;
	gap: calc(var(--default-grid-baseline) * 2);
	min-width: 0;
}

.totem-stats__label {
	padding-inline: calc(var(--default-grid-baseline) * 2);
	font-weight: 700;
	text-wrap: balance;
}

.totem-stats__box {
	box-sizing: border-box;
	min-width: 0;
	padding: calc(var(--default-grid-baseline) * 4);
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-container);
}

/* The unidades beside the tables where both fit, else one over the other. */
.totem-stats__cols {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(100%, 44em), 1fr));
	align-items: start;
	gap: calc(var(--default-grid-baseline) * 6);
}

.totem-stats h3,
.totem-stats h4 {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: var(--default-grid-baseline) calc(var(--default-grid-baseline) * 3);
	margin: 0 0 calc(var(--default-grid-baseline) * 2);
	font-size: 1.125em;
}

.totem-stats h4 {
	margin-block-start: calc(var(--default-grid-baseline) * 5);
	font-size: 1em;
}

.totem-stats h3 + h4 {
	margin-block-start: 0;
}

.totem-stats small {
	font-size: var(--font-size-small);
	font-weight: normal;
	color: var(--color-text-maxcontrast);
}

@container (max-width: 560px) {
	.totem-stats__buttons,
	.totem-stats__when {
		width: 100%;
	}

	.totem-stats__buttons > * {
		flex: 1;
	}

	.totem-stats__when {
		justify-content: space-between;
	}

	.totem-stats__label {
		flex: 1;
		text-align: center;
	}
}
</style>
