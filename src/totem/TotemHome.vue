<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!--
	The totem's home screen, «Sin conexión» and «Este tótem no existe», from the list it is given: it asks the server
	nothing, keeps no time and prints nothing. It fills a `.t-page .totem` inside an element that is the size container
	`scr`. Whoever mounts it sets --k, one design pixel fitted to that element (docs/adr/0006).
-->
<script setup>
import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ScreenHeader from './ScreenHeader.vue'
import ServicioCard from './ServicioCard.vue'
import { PAGE_SIZE, pagesOf } from './pages.js'

const props = defineProps({
	/** The centre's name. */
	establishment: { type: String, required: true },
	/** The time beside it, HH:MM. */
	clock: { type: String, required: true },
	/** The unidades this totem offers (ServicioService::forTotem). */
	servicios: { type: Array, required: true },
	/** Whether the server has given its list: until then, no servicio on screen does not mean there is none. */
	listed: { type: Boolean, required: true },
	/** Whether the last ask got no list: a notice takes the place of the cards. */
	offline: { type: Boolean, required: true },
	/** Whether that is because the address is of no tótem. */
	missing: { type: Boolean, default: false },
	/** Which page of cards shows, from 0. */
	page: { type: Number, default: 0 },
})
const emit = defineEmits(['choose', 'page'])

const pageCount = computed(() => pagesOf(props.servicios))
const shown = computed(() => props.servicios.slice(props.page * PAGE_SIZE, (props.page + 1) * PAGE_SIZE))
const empty = computed(() => props.listed && props.servicios.length === 0)
const title = computed(() => {
	if (props.offline) {
		return ''
	}
	return empty.value ? 'Bienvenido' : 'Toca la unidad a la que vienes'
})
</script>

<template>
	<ScreenHeader :establishment="establishment" :title="title" :step="offline ? -1 : 0">
		<time>{{ clock }}</time>
	</ScreenHeader>
	<div v-if="offline" class="t-msg" role="alert">
		<h2>{{ missing ? 'Este tótem no existe' : 'Sin conexión' }}</h2>
		<p>Acércate a SOME.</p>
		<p v-if="missing" class="dot">
			Revisa la dirección en Tótem, Tótems.
		</p>
		<p v-else class="dot">
			<!-- loading-check: status line -->
			Reintentando…
		</p>
	</div>
	<template v-else>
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
				@click="emit('choose', s, $event)" />
		</div>
		<div v-if="pageCount > 1" class="t-pager">
			<NcButton
				size="large"
				class="t-btn"
				:disabled="page === 0"
				@click="emit('page', page - 1)">
				Anterior
			</NcButton>
			<span>Página {{ page + 1 }} de {{ pageCount }}</span>
			<NcButton
				size="large"
				class="t-btn"
				:disabled="page >= pageCount - 1"
				@click="emit('page', page + 1)">
				Siguiente
			</NcButton>
		</div>
	</template>
</template>

<style>
/* The screen itself, which the question and the ticket stand on too, and its buttons. A button is an NcButton; its
   rules sit under .t-page .totem, so they win over NcButton's own sizes. */
.t-page *, .t-page *::before, .t-page *::after { box-sizing: border-box; }
.t-page .screen { width: 100%; height: 100%; }
.t-page .totem { background: color-mix(in srgb, var(--color-primary-element-light) 25%, var(--color-main-background)); color: var(--color-main-text); display: flex; flex-direction: column; position: relative; overflow: hidden; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
.t-page .t-cards { flex: 1; min-height: 0; display: grid; grid-auto-rows: minmax(0, 1fr); gap: calc(26 * var(--k)); padding: calc(40 * var(--k)) calc(48 * var(--k)); }
.t-page .t-pager { flex: none; display: flex; align-items: center; justify-content: space-between; gap: calc(24 * var(--k)); padding: 0 calc(48 * var(--k)) calc(40 * var(--k)); color: var(--color-text-maxcontrast); font-size: calc(38 * var(--k)); font-weight: 700; text-align: center; }
/* The page number wraps before a word of a button is cut. */
.t-page .t-pager .t-btn { flex: none; }
.t-page .totem .t-btn { min-height: calc(124 * var(--k)); padding: 0 calc(52 * var(--k)); background: var(--color-main-background); color: var(--color-main-text); border: calc(4 * var(--k)) solid var(--color-primary-element); border-radius: calc(24 * var(--k)); font: inherit; font-size: calc(44 * var(--k)); }
.t-page .totem .t-btn .button-vue__text { font-weight: 700; }
/* A notice in place of the screen: one sentence and what to do. */
.t-page .t-msg { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: calc(48 * var(--k)); padding: calc(60 * var(--k)); font-size: calc(68 * var(--k)); font-weight: 700; line-height: 1.15; text-align: center; overflow-wrap: anywhere; }
.t-page .t-msg h2 { margin: 0; font-size: calc(120 * var(--k)); line-height: 1.05; }
.t-page .t-msg p { margin: 0; }
.t-page .t-msg .dot { color: var(--color-text-maxcontrast); font-size: calc(44 * var(--k)); }
@container scr (aspect-ratio > 1) {
	/* Six columns: three cards to a row, two when they are two or four, and the last two of five share theirs. */
	.t-page .t-cards { grid-template-columns: repeat(6, minmax(0, 1fr)); padding: calc(36 * var(--k)) calc(56 * var(--k)); }
	.t-page .t-card { grid-column: span 2; }
	.t-page .t-card[data-count="1"] { grid-column: 1 / -1; }
	.t-page .t-card:is([data-count="2"], [data-count="4"], [data-count="5"]:nth-child(n + 4)) { grid-column: span 3; }
	.t-page .t-pager { padding: 0 calc(56 * var(--k)) calc(28 * var(--k)); font-size: calc(32 * var(--k)); }
	.t-page .totem .t-btn { min-height: calc(100 * var(--k)); font-size: calc(38 * var(--k)); }
}
</style>
