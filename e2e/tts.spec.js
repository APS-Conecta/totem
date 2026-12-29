// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The bundled voice, for real: a call on a display whose pantalla has a voice must be spoken by
// the Piper model running in the browser from this app's own files (docs/adr/0005), not by the
// operating system's voice. The proof is the audio itself: a buffer a few seconds long played
// through WebAudio after the chime. Needs `make tts-assets`; the model's first load takes a while.
//
// The length bound holds for one phrase only, so the run id the world puts in its names stays out of it
// (#108): the phrase is fixed per Playwright worker, servicio «Farmacia N» after the worker and box «Ventanilla».

const { test, expect } = require('@playwright/test')
const { FEED, call, callNew, chimes, freeServicio, login, openDisplay, recordVoiceWorkers, world } = require('./helpers')

// No number in it: said as itself, or as «ventanilla» while it is the instance's only box: one word either way.
// Another worker's box, or one a run left behind, may exist: the phrase is matched with both.
const BOX = 'Ventanilla'

/** Record the duration of every audio buffer the room plays in window.__voiceBuffers: the chime is oscillators, the voice is a buffer. */
async function recordVoiceBuffers(room) {
	await room.addInitScript(() => {
		window.__voiceBuffers = []
		const create = AudioContext.prototype.createBufferSource
		AudioContext.prototype.createBufferSource = function() {
			const source = create.call(this)
			const start = source.start.bind(source)
			source.start = (...args) => {
				window.__voiceBuffers.push(source.buffer.duration)
				return start(...args)
			}
			return source
		}
	})
}

for (const [voice, secondBox] of [['hombre', false], ['mujer', true]]) {
	test(`a call is spoken aloud by the bundled ${voice} voice${secondBox ? ', with a second box in the instance' : ''}`, async ({ browser, page }, testInfo) => {
		test.setTimeout(120_000)
		await login(page)
		// One name per worker: a test running at the same time in another worker never takes it.
		const servicioName = `Farmacia ${testInfo.parallelIndex + 1}`
		await freeServicio(page, { name: servicioName })
		const w = await world(page, { pantalla: { volume: 100, voice }, servicioName: () => servicioName, boxName: BOX })
		let other
		try {
			if (secondBox) {
				other = await call(page, 'POST', '/apps/totem/boxes', { name: 'Otra', servicioIds: [w.servicio.id] })
			}
			const room = await (await browser.newContext({ locale: 'es-CL' })).newPage()
			await recordVoiceBuffers(room)
			await recordVoiceWorkers(room)
			await room.goto('/apps/totem/display/' + w.screen.slug)

			expect(await callNew(page, w, true)).toBe(`${w.prefix}-P-001`)
			await expect.poll(() => room.evaluate(() => window.__voiceWorkers.flatMap(({ said }) => said)), { timeout: 90_000, intervals: [1000] })
				.toContainEqual(expect.stringMatching(new RegExp(`^${servicioName}, preferente 1\\. Dirígete a [Vv]entanilla\\.$`)))

			// Two sayings of a ~3-5 s phrase, after the model has loaded and synthesized.
			await expect.poll(() => room.evaluate(() => window.__voiceBuffers.length), { timeout: 90_000, intervals: [1000] }).toBeGreaterThanOrEqual(2)
			const durations = await room.evaluate(() => window.__voiceBuffers)
			expect(durations[0]).toBeGreaterThan(2)
			expect(durations[0]).toBeLessThan(8)
		} finally {
			if (other) {
				await call(page, 'DELETE', `/apps/totem/boxes/${other.id}`).catch(() => {})
			}
			await w.cleanup()
		}
	})
}

test('a phrase the bundled voice never answers leaves the next llamado its Aviso', async ({ browser, page }) => {
	test.setTimeout(150_000)
	await login(page)
	const w = await world(page, { pantalla: { volume: 100, voice: 'mujer' } })
	try {
		const room = await openDisplay(browser, w)
		// The espeak-ng data the phonemizer downloads for a phrase fails: the loaded worker never answers it (#35).
		let refused = 0
		await room.context().route('**/piper_phonemize.data', (route) => {
			refused += 1
			return route.abort()
		})
		const card = room.getByRole('status')

		const unanswered = await callNew(page, w)
		await expect(card).toContainText(unanswered, { timeout: 8_000 })
		await expect.poll(() => refused, { timeout: 90_000, intervals: [1000] }).toBeGreaterThan(0)
		expect(await chimes(room)).toBe(1)

		const next = await callNew(page, w)
		// The unanswered phrase fails after its time limit, so the next llamado takes the card and rings.
		await expect(card).toContainText(next, { timeout: 60_000 })
		await expect.poll(() => chimes(room)).toBe(2)
	} finally {
		await w.cleanup()
	}
})

test('a phrase that the browser stops halfway leaves the next llamado the card, and is not finished later', async ({ browser, page }) => {
	test.setTimeout(150_000)
	await login(page)
	const w = await world(page, { pantalla: { volume: 100, voice: 'mujer' } })
	try {
		const room = await openDisplay(browser, w)
		await recordVoiceBuffers(room)
		await room.reload()
		await room.waitForResponse(FEED)
		const buffers = () => room.evaluate(() => window.__voiceBuffers.length)

		const stopped = await callNew(page, w)
		await expect.poll(buffers, { timeout: 90_000, intervals: [200] }).toBe(1)
		await room.evaluate(() => window.__audio.suspend())
		const card = room.getByRole('status')
		await expect(card).toContainText(stopped)

		const next = await callNew(page, w)
		await expect(card).toContainText(next, { timeout: 15_000 })
		await room.evaluate(() => window.__audio.resume())
		const heard = await callNew(page, w)
		await expect(card).toContainText(heard, { timeout: 15_000 })
		const after = await callNew(page, w)
		await expect(card).toContainText(after, { timeout: 40_000 })
		// Played until this one took the card: the stopped phrase once, and the llamado before it once, as this one waited.
		expect(await buffers()).toBe(2)
	} finally {
		await w.cleanup()
	}
})

test('a Pantalla whose voice changes keeps only the new voice loaded, and speaks with it', async ({ browser, page }) => {
	test.setTimeout(180_000)
	await login(page)
	const w = await world(page, { pantalla: { volume: 100, voice: 'mujer' } })
	try {
		const room = await openDisplay(browser, w)
		await recordVoiceWorkers(room)
		await room.reload()
		const workers = () => room.evaluate(() => window.__voiceWorkers.map(({ voice, ready, said, spoke, terminated }) => ({ voice, ready, said: said.length > 0, spoke, terminated })))
		await expect.poll(workers, { timeout: 90_000, intervals: [1000] }).toEqual([{ voice: 'mujer', ready: true, said: false, spoke: false, terminated: false }])

		await call(page, 'PUT', `/apps/totem/pantallas/${w.screen.id}`, { ...w.screen, voice: 'hombre' })
		await expect.poll(workers, { timeout: 90_000, intervals: [1000] }).toEqual([
			{ voice: 'mujer', ready: true, said: false, spoke: false, terminated: true },
			{ voice: 'hombre', ready: true, said: false, spoke: false, terminated: false },
		])

		await callNew(page, w)
		await expect.poll(workers, { timeout: 60_000, intervals: [1000] }).toEqual([
			{ voice: 'mujer', ready: true, said: false, spoke: false, terminated: true },
			{ voice: 'hombre', ready: true, said: true, spoke: true, terminated: false },
		])
	} finally {
		await w.cleanup()
	}
})

test('a model that downloads for longer than the load time limit still loads, and a later llamado is spoken by it', async ({ browser, page }) => {
	test.setTimeout(240_000)
	await login(page)
	const w = await world(page, { pantalla: { volume: 100, voice: 'mujer' } })
	try {
		const room = await openDisplay(browser, w)
		// A slow link: the model's download is held past the 60 s a llamado waits for the load (#65), then let through.
		let release
		const held = new Promise((resolve) => {
			release = resolve
		})
		let requested = 0
		await room.context().route('**/*.onnx', async (route) => {
			requested += 1
			await held
			await route.continue().catch(() => {}) // the request is gone if its worker was ended
		})
		await recordVoiceWorkers(room)
		await recordVoiceBuffers(room)
		await room.reload()
		// Any feed answer after the load means the first one was given: from here a llamado is new.
		await room.waitForResponse(FEED)
		await expect.poll(() => requested, { timeout: 30_000, intervals: [500] }).toBe(1)
		const card = room.getByRole('status')
		const buffers = () => room.evaluate(() => window.__voiceBuffers)

		// Past the time limit, with the model still downloading: the llamado rings and falls back.
		await room.waitForTimeout(62_000)
		const meanwhile = await callNew(page, w)
		await expect(card).toContainText(meanwhile, { timeout: 8_000 })
		await expect.poll(() => chimes(room), { timeout: 10_000, intervals: [500] }).toBe(1)
		expect(await buffers()).toEqual([])

		release()
		const workers = () => room.evaluate(() => window.__voiceWorkers.map(({ ready, terminated }) => ({ ready, terminated })))
		await expect.poll(workers, { timeout: 90_000, intervals: [1000] }).toEqual([{ ready: true, terminated: false }])

		const later = await callNew(page, w)
		// The bundled voice may load in time to say the first one, which then holds the card meanwhile.
		await expect(card).toContainText(later, { timeout: 40_000 })
		const played = (await buffers()).length
		await expect.poll(async () => (await buffers()).length, { timeout: 60_000, intervals: [1000] }).toBeGreaterThanOrEqual(played + 2)
		expect((await buffers())[0]).toBeGreaterThan(2)
		expect(await workers()).toEqual([{ ready: true, terminated: false }])
	} finally {
		await w.cleanup()
	}
})
