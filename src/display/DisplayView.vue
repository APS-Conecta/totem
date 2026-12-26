<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!--
	The waiting-room display. Public, read-only, no personal data: it polls the feed, hands DisplayScreen.vue the
	llamados to draw, and announces each new call (chimes + voice) while a pulsing frame breathes for people who cannot
	hear; the calls missed during a feed outage are shown but only the newest is announced.
-->
<template>
	<div class="stage">
		<DisplayScreen
			:establishment="establishment"
			:llamados="calls"
			:pulse="pulse"
			:failure="failure" />
	</div>
</template>

<script setup>
import { loadState } from '@nextcloud/initial-state'
import { onBeforeUnmount, ref } from 'vue'
import DisplayScreen from './DisplayScreen.vue'
import { readFeed, warnError } from '../api.js'
import { announce, warmUp } from '../lib/announce.js'
import { audioReady, unlockAudio } from '../lib/chime.js'
import { poll } from '../lib/poll.js'

const PULSE_MS = 6000
const KEEP = 200

const slug = loadState('totem', 'slug', '')
const establishment = loadState('totem', 'establishment', '')
const calls = ref([]) // every llamado of the Día the feed last named, oldest first
const failure = ref('') // why the last ask got no feed, as DisplayScreen takes it
const pulse = ref(false)

let cursor = 0
let day = null
let opened = false
let warmed = null // the voice last warmed up, so an answer that keeps it loads nothing again
let reconnected = false
let pulseTimer = null

/**
 *
 * @param data
 */
function onData(data) {
	cursor = data.cursor
	const held = data.day === day ? calls.value : []
	day = data.day
	calls.value = [...held, ...data.llamados].slice(-KEEP)
	// Every answer: the Pantalla's voice or volume can change after the page opened.
	const { volume, voice } = data.pantalla
	if (volume > 0 && voice !== warmed) {
		warmUp(voice)
		warmed = voice
	}
	// The first answer is the day so far: show it, never announce it (a reload must not repeat the day).
	if (opened && data.llamados.length > 0) {
		// Sound still blocked: show the call, never announce it, or it would play as a backlog after the touch.
		// Read on every answer: the context can stop (a screen lock) or start by itself after the page opened.
		if (audioReady()) {
			// Back from an outage, the answer holds every llamado missed: announce only the one on the card.
			for (const call of reconnected ? data.llamados.slice(-1) : data.llamados) {
				announce({ text: call.spoken, volume: data.pantalla.volume, voice: data.pantalla.voice }).catch((e) => warnError('announce', e))
			}
		}
		pulse.value = true
		clearTimeout(pulseTimer)
		pulseTimer = setTimeout(() => {
			pulse.value = false
		}, PULSE_MS)
	}
	opened = true
	reconnected = false
}

const polling = poll({
	load: () => readFeed(slug, cursor),
	onData,
	// Only a 404 says that the address is of no pantalla; it can be created later, so the page keeps asking.
	onError: (error) => {
		failure.value = error.response?.status === 404 ? 'missing' : 'offline'
	},
	onOnline: () => {
		failure.value = ''
		reconnected = true
	},
	every: 2000,
})

// The page asks for its sound as it opens and on any touch or key, the two a browser that blocks it takes: a touch
// counts for the browser as it ends (pointerup), not as it starts.
const startSound = () => unlockAudio()
startSound()
window.addEventListener('pointerup', startSound)
window.addEventListener('keydown', startSound)

onBeforeUnmount(() => {
	window.removeEventListener('pointerup', startSound)
	window.removeEventListener('keydown', startSound)
	polling.stop()
	clearTimeout(pulseTimer)
})
</script>

<style>
/* The page is chromeless and fills the screen: the size container DisplayScreen.vue draws in. */
.stage { position: fixed; inset: 0; z-index: 10000; container: scr / size; }
</style>
