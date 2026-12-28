<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<script setup>
import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import ChevronRight from 'vue-material-design-icons/ChevronRight.vue'
import Lock from 'vue-material-design-icons/Lock.vue'
import { readableOn } from '../lib/color.js'
import { vFit } from './fit.js'

const props = defineProps({
	/** One unidad of the totem's list (ServicioService::forTotem). */
	servicio: { type: Object, required: true },
	/** How many cards share the screen, one to six: it sets the card's shape and sizes. */
	count: { type: Number, required: true },
})

/** Whether a patient can choose it: the server refuses a turno of a unidad that is closed or has none left today. */
const available = computed(() => props.servicio.isOpen && !props.servicio.noneLeft)
</script>

<template>
	<NcButton
		size="large"
		class="t-card"
		:data-count="count"
		:disabled="!available">
		<span class="pre" :style="available ? { background: servicio.color, color: readableOn(servicio.color) } : null">
			<span class="room"><span v-fit>{{ servicio.prefix }}</span></span>
		</span>
		<span class="room">
			<span v-fit>
				<span class="name">{{ servicio.name }}</span>
				<span class="facts">
					<template v-if="available"><span>{{ servicio.waiting }} en espera</span><span>Hasta las {{ servicio.closes }}</span></template>
					<span v-else class="hours"><Lock />{{ servicio.isOpen ? 'Hoy no quedan turnos. Vuelve mañana' : `Cerrada. Atiende de ${servicio.opens} a ${servicio.closes}` }}</span>
				</span>
			</span>
		</span>
		<ChevronRight v-if="available" />
	</NcButton>
</template>

<style>
/* Sized in the design pixels (--k) of the screen that holds it, which is also the size container `scr`. The shape and
   the sizes follow how many cards share that screen (docs/mockups/redesign.html): --block is the width of the prefix's
   block, and --pre and --name are the largest sizes of the prefix and the name, which take the largest one that fits
   (fit.js); --facts is the size of the line under the name, never larger than the name. The doubled class wins over
   NcButton's own rules, its hover included. */
.button-vue.t-card.t-card { --block: 270; --pre: 81; --name: 90; --facts: 42; display: flex; align-items: stretch; width: auto; min-width: 0; min-height: 0; padding: 0; overflow: hidden; background: var(--color-main-background); color: var(--color-main-text); border: calc(4 * var(--k)) solid var(--color-border-dark); border-radius: calc(32 * var(--k)); box-shadow: 0 calc(10 * var(--k)) calc(24 * var(--k)) calc(-14 * var(--k)) var(--color-box-shadow); font: inherit; line-height: 1.12; text-align: start; }
.button-vue.t-card.t-card:hover:not(:disabled) { background: var(--color-main-background); color: var(--color-main-text); }
.button-vue.t-card.t-card:active:not(:disabled) { background: var(--color-main-background); border-color: var(--color-primary-element); }
/* A closed unidad, or one with no turnos left: grey instead of its colour, at full strength (NcButton fades a disabled button). */
.button-vue.t-card.t-card:disabled { background: var(--color-background-dark); box-shadow: none; filter: none; opacity: 1; }
/* The card lays its parts out itself, not NcButton's wrappers. */
.button-vue.t-card :is(.button-vue__wrapper, .button-vue__text) { display: contents; }
.t-card .pre { flex: none; display: flex; width: calc(var(--block) * var(--k)); background: var(--color-background-darker); font-weight: 900; text-align: center; }
.t-card .pre .room { margin: calc(16 * var(--k)); white-space: nowrap; }
.t-card .pre .room > span { font-size: calc(min(var(--f), var(--pre)) * var(--k)); }
.t-card .room { flex: 1; white-space: normal; min-width: 0; min-height: 0; margin: calc(20 * var(--k)) calc(40 * var(--k)); display: flex; flex-direction: column; justify-content: center; }
.t-card .name { display: block; font-size: calc(min(var(--f), var(--name)) * var(--k)); font-weight: 700; text-wrap: balance; }
.t-card .facts { display: flex; flex-wrap: wrap; gap: 0 calc(26 * var(--k)); margin-top: calc(12 * var(--k)); font-size: calc(min(var(--f), var(--facts)) * var(--k)); font-weight: 600; color: var(--color-text-maxcontrast); }
.t-card .hours { display: flex; align-items: center; gap: calc(12 * var(--k)); color: var(--color-main-text); }
.t-card .lock-icon svg { width: 1.2em; height: 1.2em; }
.t-card .chevron-right-icon { flex: none; align-self: center; margin-inline-end: calc(36 * var(--k)); color: var(--color-primary-element); }
.t-card .chevron-right-icon svg { width: calc(80 * var(--k)); height: calc(80 * var(--k)); }
.button-vue.t-card.t-card[data-count="1"] { --pre: 210; --name: 130; --facts: 52; flex-direction: column; }
.t-card[data-count="1"] .pre { width: auto; flex: 1.2; }
.t-card[data-count="1"] > .button-vue__wrapper > .button-vue__text > .room { margin: calc(60 * var(--k)); }
.t-card[data-count="1"] .chevron-right-icon { display: none; }
.button-vue.t-card.t-card:is([data-count="4"], [data-count="5"], [data-count="6"]) { --block: 210; --pre: 63; --facts: 36; }
.button-vue.t-card.t-card[data-count="4"] { --name: 74; }
.button-vue.t-card.t-card[data-count="5"] { --name: 70; }
.button-vue.t-card.t-card[data-count="6"] { --name: 66; }
@container scr (aspect-ratio > 1) {
	.t-card .room { margin-inline: calc(32 * var(--k)); }
	.button-vue.t-card.t-card[data-count="1"] { --name: 140; --facts: 40; flex-direction: row; }
	.button-vue.t-card.t-card:is([data-count="2"], [data-count="3"]) { --pre: 140; --facts: 40; flex-direction: column; }
	.button-vue.t-card.t-card[data-count="2"] { --name: 110; }
	.button-vue.t-card.t-card[data-count="3"] { --name: 88; }
	.t-card:is([data-count="2"], [data-count="3"]) .pre { width: auto; flex: 1; }
	.button-vue.t-card.t-card:is([data-count="4"], [data-count="5"], [data-count="6"]) { --block: 170; --pre: 54; --name: 54; --facts: 32; }
	.button-vue.t-card.t-card[data-count="4"] { --name: 72; }
	.t-card:not([data-count="4"]) .chevron-right-icon { display: none; }
}
</style>
