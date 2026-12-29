<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!--
	The waiting-room display. Public, read-only, no personal data: it polls the feed and gives the card to the new
	llamados one at a time, in order. Each holds it while it is announced (chimes + voice) and at least while a pulsing
	frame breathes for people who cannot hear; DisplayScreen.vue draws the card, the ones that wait and the earlier
	ones. The calls missed during a feed outage are shown but only the newest is announced.
-->
<template>
	<div class="stage">
		<DisplayScreen
			:establishment="establishment"
			:llamados="calls"
			:current="current"
			:waiting="waiting"
			:pulse="pulse"
			:failure="failure" />
	</div>
</template>

<script setup>
import { loadState } from '@nextcloud/initial-state'
import { onBeforeUnmount, ref } from 'vue'
import DisplayScreen from './DisplayScreen.vue'
import { warnError } from '../api.js'
import { announce, warmUp } from '../lib/announce.js'
import { audioReady, unlockAudio } from '../lib/chime.js'
import { failureOf, feedReader } from '../lib/feed.js'
import { poll } from '../lib/poll.js'

const PULSE_MS = 6000

const slug = loadState('totem', 'slug', '')
const establishment = loadState('totem', 'establishment', '')
const calls = ref([]) // every llamado of the Día the feed last named, oldest first
const current = ref(null) // the one on the card
const waiting = ref([]) // the new ones that wait for the card, in order, one for each turno
const failure = ref('') // why the last ask got no feed, as DisplayScreen takes it
const pulse = ref(false)

let day = null // the Día the feed last named: none until its first answer
let sound = null // the Pantalla's volume and voice, as the feed last gave them
let warmed = null // the voice last warmed up, so an answer that keeps it loads nothing again
let reconnected = false
let showing = false // whether showWaiting runs

/**
 *
 * @param data
 */
function onData(data) {
	calls.value = data.calls
	// Every answer: the Pantalla's voice or volume can change after the page opened.
	const { volume, voice } = data.pantalla
	sound = { volume, voice }
	if (volume > 0 && voice !== warmed) {
		warmUp(voice)
		warmed = voice
	}
	if (day === null) {
		// The first answer is the day so far: show it, never announce it (a reload must not repeat the day).
		current.value = data.calls.at(-1) ?? null
	} else {
		if (data.day !== day) {
			current.value = null
			waiting.value = []
		}
		data.llamados.forEach(wait)
		showWaiting()
	}
	day = data.day
	reconnected = false
}

/**
 * Puts a new llamado behind those that wait, or in the place of the one of its turno that still waits.
 *
 * @param call
 * @param i its place in the feed's answer
 * @param answer
 */
function wait(call, i, answer) {
	const place = waiting.value.findIndex(({ label }) => label === call.label)
	if (place >= 0) {
		waiting.value[place] = call
	} else if (!reconnected || i === answer.length - 1) {
		// Back from an outage, the answer holds every llamado missed: only the newest one is new to the room.
		waiting.value.push(call)
	}
}

/** Gives the card to each llamado that waits: it holds it until its Aviso ends, and at least while its frame pulses. */
async function showWaiting() {
	if (showing) {
		return
	}
	showing = true
	while (waiting.value.length > 0) {
		current.value = waiting.value.shift()
		pulse.value = true
		const pulsed = new Promise((resolve) => setTimeout(resolve, PULSE_MS)).then(() => {
			pulse.value = false
		})
		await Promise.all([pulsed, announceCurrent()])
	}
	showing = false
}

/** Announces the llamado on the card, said once if another waits by then; ends when its Aviso does, also when it fails. */
async function announceCurrent() {
	// Sound still blocked: show the call, never announce it, or it would play late, after the touch. Asked for each
	// call: the context can stop (a screen lock) or start by itself after the page opened.
	if (audioReady()) {
		const again = () => waiting.value.length === 0
		await announce({ text: current.value.spoken, ...sound, again }).catch((e) => warnError('announce', e))
	}
}

const polling = poll({
	load: feedReader(slug),
	onData,
	onError: (error) => {
		failure.value = failureOf(error)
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
	waiting.value = [] // showWaiting ends with the llamado on the card
})
</script>

<style>
/* The page is chromeless and fills the screen: the size container DisplayScreen.vue draws in. */
.stage { position: fixed; inset: 0; z-index: 10000; container: scr / size; }
</style>
