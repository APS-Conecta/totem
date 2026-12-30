// SPDX-License-Identifier: AGPL-3.0-or-later

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Say `text` twice (a room is noisy and a voice is gone once spoken) with the first engine that
 * can, or once when `again`, asked as the first saying ends, answers false. An engine is
 * `{ name, available(), say(text, volume) }`; an unavailable or failing one hands over to the next.
 * Answers the name of the engine that spoke, or null when none could: the chime and the pulsing
 * card still announce, so this never throws.
 *
 * @param text
 * @param root0
 * @param root0.engines
 * @param root0.volume
 * @param root0.pauseMs
 * @param root0.again
 */
export async function speak(text, { engines, volume, pauseMs = 700, again = () => true }) {
	if (volume <= 0) {
		return null
	}
	for (const engine of engines) {
		try {
			if (!(await engine.available())) {
				continue
			}
			await engine.say(text, volume)
			if (again()) {
				await sleep(pauseMs)
				await engine.say(text, volume)
			}
			return engine.name
		} catch {
			// try the next engine
		}
	}
	return null
}

const spanish = (voices) => voices.find((v) => /^es[-_]CL/i.test(v.lang)) ?? voices.find((v) => /^es/i.test(v.lang)) ?? null

/**
 * The voices `synth` has. Chromium-based browsers commonly answer the first getVoices() with an
 * empty list, load it in the background and then fire voiceschanged: an empty list waits for
 * that event, at most `ms`, so a browser that never fires it still answers.
 *
 * @param synth
 * @param ms
 */
function loadedVoices(synth, ms = 1000) {
	const voices = synth.getVoices()
	if (voices.length > 0) {
		return Promise.resolve(voices)
	}
	return new Promise((resolve) => {
		let timer = null
		const done = () => {
			clearTimeout(timer)
			synth.removeEventListener('voiceschanged', done)
			resolve(synth.getVoices())
		}
		timer = setTimeout(done, ms)
		synth.addEventListener('voiceschanged', done)
	})
}

/** Longer than any phrase: a browser that never tells the end of one must not hold the llamados that wait. */
const SAY_TIMEOUT_MS = 30000

/**
 * The browser's own voice: the last resort. It depends on what the operating system has
 * installed, which on a kiosk is often no Spanish voice at all (docs/adr/0005).
 */
export function browserEngine() {
	const synth = () => globalThis.window?.speechSynthesis
	return {
		name: 'browser',
		async available() {
			return (synth() ?? null) !== null && spanish(await loadedVoices(synth())) !== null
		},
		say(text, volume) {
			let timer
			return new Promise((resolve, reject) => {
				const utterance = new SpeechSynthesisUtterance(text)
				utterance.lang = 'es-CL'
				utterance.voice = spanish(synth().getVoices())
				utterance.rate = 0.85
				utterance.volume = Math.min(1, volume / 100)
				utterance.onend = resolve
				utterance.onerror = (event) => reject(new Error(event.error))
				timer = setTimeout(() => {
					synth().cancel()
					reject(new Error('the browser voice did not end'))
				}, SAY_TIMEOUT_MS)
				synth().speak(utterance)
			}).finally(() => clearTimeout(timer))
		},
	}
}
