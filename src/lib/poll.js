// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Ask `load` now and then every `every` ms, handing each result to `onData`.
 * On failure it says `onOffline` once, then retries with the wait doubling up
 * to `maxBackoff`; on the first success after that it says `onOnline` once and
 * returns to the normal rhythm. `onError` gets the error of every failure, whose
 * cause can change before the next success. The display and the totem both live on this.
 *
 * @param root0
 * @param root0.load
 * @param root0.onData
 * @param root0.onOffline
 * @param root0.onOnline
 * @param root0.onError
 * @param root0.every
 * @param root0.maxBackoff
 */
export function poll({ load, onData, onOffline = () => {}, onOnline = () => {}, onError = () => {}, every = 2000, maxBackoff = 30000 }) {
	let timer = null
	let stopped = false
	let wait = every
	let offline = false

	/**
	 *
	 */
	async function tick() {
		try {
			const result = await load()
			if (stopped) {
				return
			}
			if (offline) {
				offline = false
				onOnline()
			}
			wait = every
			onData(result)
		} catch (error) {
			if (stopped) {
				return
			}
			if (!offline) {
				offline = true
				onOffline()
			}
			onError(error)
			wait = Math.min(wait * 2, maxBackoff)
		}
		if (!stopped) {
			timer = setTimeout(tick, wait)
		}
	}

	tick()

	return {
		stop() {
			stopped = true
			clearTimeout(timer)
		},
	}
}
