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

/** Gives `page`, from its next load, that voice: it says each phrase in 2.5 s, or for as long as the test holds it. */
async function giveBrowserVoice(page) {
	await page.context().route('**/models/*.onnx.json', (route) => route.abort())
	await page.addInitScript(() => {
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
		let cut = () => {}
		synth.cancel = () => cut()
		synth.speak = (utterance) => {
			const labels = (rows) => [...document.querySelectorAll(rows)].map((label) => label.textContent)
			window.__spoken.push({ text: utterance.text, card: labels('.d-now .d-number'), next: labels('.d-next .d-label') })
			cut = () => utterance.onerror({ error: 'canceled' })
			setTimeout(() => Promise.resolve(window.__held).then(() => utterance.onend()), 2_500)
		}
		Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth })
		window.SpeechSynthesisUtterance = class {
			constructor(text) { this.text = text }
		}
	})
}

/** The display of `w`'s Pantalla whose browser has that voice. */
async function openWithBrowserVoice(browser, w) {
	const room = await openDisplay(browser, w)
	await giveBrowserVoice(room)
	await room.reload()
	// Any feed answer after the load means the first one was given: from here a llamado is new.
	await room.waitForResponse(FEED)
	return room
}

/** What `room` has said: the number of each turno, with the card and «Enseguida» as it began to say it. */
const said = (room) => room.evaluate(() => window.__spoken.map(({ text, card, next }) => ({ turno: text.match(/general (\d+)\./)[1], card, next })))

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

test('two ventanillas that call at once: each turno has the card while it is said, the first once and the second, with nobody behind it, twice', async ({ browser, page }) => {
	await login(page)
	const w = await world(page, { pantalla: { volume: 100, voice: 'mujer' } })
	const other = await secondVentanilla(page, w)
	try {
		const room = await openWithBrowserVoice(browser, w)

		const [first, second] = await inOneAnswer(room, async () => [await callNew(page, w), await callNew(page, other)])
		expect([first, second]).toEqual([`${w.prefix}-G-001`, `${w.prefix}-G-002`])

		await expect.poll(() => said(room), { timeout: 30_000 }).toEqual([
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

test('a llamado that arrives while another is said the first time waits for its end, and leaves out its second time', async ({ browser, page }) => {
	await login(page)
	const w = await world(page, { pantalla: { volume: 100, voice: 'mujer' } })
	const other = await secondVentanilla(page, w)
	try {
		const room = await openWithBrowserVoice(browser, w)
		await room.evaluate(() => {
			window.__held = new Promise((resolve) => {
				window.__release = resolve
			})
		})

		const first = await callNew(page, w)
		await expect.poll(() => said(room), { timeout: 15_000 }).toEqual([{ turno: '1', card: [first], next: [] }])
		const second = await callNew(page, other)
		await expect(room.locator('.d-next .d-label')).toHaveText([second], { timeout: 8_000 })
		// Past the six seconds of the frame the phrase still goes on, and nothing cuts it.
		await expect(room.getByRole('status')).not.toHaveClass(/pulse/, { timeout: 8_000 })
		expect(await said(room)).toHaveLength(1)
		await expect(room.getByRole('status')).toContainText(first)

		await room.evaluate(() => window.__release())
		await expect.poll(() => said(room), { timeout: 30_000 }).toEqual([
			{ turno: '1', card: [first], next: [] },
			{ turno: '2', card: [second], next: [] },
			{ turno: '2', card: [second], next: [] },
		])
	} finally {
		await other.cleanup()
		await w.cleanup()
	}
})

test('«Probar aviso» in the editor of a pantalla says its sample twice', async ({ page }) => {
	await login(page)
	const w = await world(page, { pantalla: { volume: 100, voice: 'mujer' } })
	try {
		await giveBrowserVoice(page)
		await page.goto('/apps/totem/admin#pantallas')
		await page.reload()
		await page.getByRole('button', { name: `Editar ${w.screen.name}` }).click()
		await page.getByRole('button', { name: 'Probar aviso' }).click()

		const sample = 'Farmacia, preferente 12. Dirígete a ventanilla 2.'
		await expect.poll(() => page.evaluate(() => window.__spoken.map(({ text }) => text)), { timeout: 15_000 }).toEqual([sample, sample])
	} finally {
		await w.cleanup()
	}
})
