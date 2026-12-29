// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The browser's own voice, the fallback when the bundled voice cannot load (docs/adr/0005), speaks the
// first llamado after a page load (#43). Chromium-based browsers commonly answer the first
// speechSynthesis.getVoices() with an empty list, load the voices in the background and then fire
// voiceschanged. The suite's Chrome has no voices of its own, so the page gets a speechSynthesis that
// behaves that way, with one Spanish voice, and keeps what it is asked to say and what the screen shows as it says
// it. The bundled voice's model requests are refused, so every Aviso falls back to the browser's voice.

const { test, expect } = require('@playwright/test')
const { FEED, callNew, inOneAnswer, login, openDisplay, secondVentanilla, world } = require('./helpers')

/** The display of `w`'s Pantalla whose browser has that voice: it says each phrase in 2.5 s. */
async function openWithBrowserVoice(browser, w) {
	const room = await openDisplay(browser, w)
	await room.context().route('**/models/*.onnx.json', (route) => route.abort())
	await room.addInitScript(() => {
		window.__spoken = []
		const voices = [{ lang: 'es-CL', name: 'Español (Chile)' }]
		const synth = new EventTarget()
		let loaded = false
		let loading = false
		synth.getVoices = () => {
			if (!loaded && !loading) {
				loading = true
				setTimeout(() => {
					loaded = true
					synth.dispatchEvent(new Event('voiceschanged'))
				}, 100)
			}
			return loaded ? voices : []
		}
		synth.cancel = () => {}
		synth.speak = (utterance) => {
			const labels = (rows) => [...document.querySelectorAll(rows)].map((label) => label.textContent)
			window.__spoken.push({ text: utterance.text, card: labels('.d-now .d-number'), next: labels('.d-next .d-label') })
			setTimeout(() => utterance.onend?.(), 2_500)
		}
		Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth })
		window.SpeechSynthesisUtterance = class {
			constructor(text) { this.text = text }
		}
	})
	await room.reload()
	// Any feed answer after the load means the first one was given: from here a llamado is new.
	await room.waitForResponse(FEED)
	return room
}

test('the first llamado after a page load is spoken by the browser voice whose list loads late', async ({ browser, page }) => {
	await login(page)
	const w = await world(page, { pantalla: { volume: 100, voice: 'mujer' } })
	try {
		const room = await openWithBrowserVoice(browser, w)

		const label = await callNew(page, w)
		await expect(room.getByRole('status')).toContainText(label, { timeout: 8_000 })
		// Said twice, after the chime.
		await expect.poll(() => room.evaluate(() => window.__spoken.length), { timeout: 15_000 }).toBe(2)
	} finally {
		await w.cleanup()
	}
})

test('two ventanillas that call at once: each turno has the card while it is said, and the second waits under «Enseguida»', async ({ browser, page }) => {
	await login(page)
	const w = await world(page, { pantalla: { volume: 100, voice: 'mujer' } })
	const other = await secondVentanilla(page, w)
	try {
		const room = await openWithBrowserVoice(browser, w)

		const [first, second] = await inOneAnswer(room, async () => [await callNew(page, w), await callNew(page, other)])
		expect([first, second]).toEqual([`${w.prefix}-G-001`, `${w.prefix}-G-002`])

		// Each is said twice, which takes longer than the six seconds of the frame.
		const said = () => room.evaluate(() => window.__spoken.map(({ text, card, next }) => ({ turno: text.match(/general (\d+)\./)[1], card, next })))
		await expect.poll(said, { timeout: 30_000 }).toEqual([
			{ turno: '1', card: [first], next: [second] },
			{ turno: '1', card: [first], next: [second] },
			{ turno: '2', card: [second], next: [] },
			{ turno: '2', card: [second], next: [] },
		])
		await expect(room.locator('.d-row')).toHaveText([new RegExp(first)])
	} finally {
		await other.cleanup()
		await w.cleanup()
	}
})
