<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<template>
	<DisplayScreen
		:establishment="establishment"
		:llamados="calls"
		:current="calls.at(-1)"
		:failure="failure" />
</template>

<script>
import { loadState } from '@nextcloud/initial-state'
import DisplayScreen from '../display/DisplayScreen.vue'
import { failureOf, feedReader } from '../lib/feed.js'
import { pollInView } from '../lib/pollInView.js'

/**
 * Six requests a minute, where the pantalla's own page makes thirty: the server counts both, by address, towards the
 * 900 a minute of DisplayController::feed.
 */
const FEED_EVERY = 10000

/** What a pantalla shows now, from its own feed and with no sound. */
export default {
	name: 'PantallaScreen',
	components: { DisplayScreen },
	props: {
		slug: { type: String, required: true },
	},

	data() {
		return { establishment: loadState('totem', 'establishment', ''), calls: [], failure: '' }
	},

	created() {
		this.polling = pollInView({
			load: feedReader(this.slug),
			onData: ({ calls }) => {
				this.calls = calls
				this.failure = ''
			},
			onError: (error) => {
				this.failure = failureOf(error)
			},
			every: FEED_EVERY,
		})
	},

	beforeUnmount() {
		this.polling.stop()
	},
}
</script>
