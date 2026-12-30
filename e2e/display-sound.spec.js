// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The Pantalla's sound, in a real browser: it starts by itself where Chrome runs with the kiosk's option
// (e2e/browser.js) and with one touch or key where Chrome blocks it, and the page says nothing about it. The
// Aviso of a new llamado follows the page's AudioContext as it is at that moment, not as it was when the page
// opened (#49): suspend() is what an audio-session interruption or a screen lock does to it.
//
// The Pantalla has sound but no voice, so an Aviso is the chime alone, counted by openDisplay.

const { test, expect } = require('@playwright/test')
const { FEED, callNew, chimes, inOneAnswer, launchSoundBlocked, login, openDisplay, world } = require('./helpers')

/** The page offers nothing to press and has no word about sound. */
async function saysNothingOfSound(room) {
	const stage = room.locator('.stage')
	await expect(stage).toContainText('Últimos llamados')
	await expect(stage.getByRole('button')).toHaveCount(0)
	await expect(stage).not.toContainText(/sonido|voz/i)
}

/**
 * Waits until `room` has read what the server knew when this was called: the first answer may be older, the
 * second is not, and the page asks for the third once it has read the second. It asks the page nothing, because
 * Chrome takes Playwright's own page.evaluate and locators for a touch.
 */
async function readsTheFeed(room) {
	for (let answer = 1; answer <= 3; answer++) {
		await room.waitForResponse(FEED)
	}
}

/** The next llamado is shown and rings one chime: with `rung` chimes so far, one more. */
async function nextLlamadoIsHeard(room, page, w, rung = 0) {
	const heard = await callNew(page, w)
	await expect(room.getByRole('status')).toContainText(heard, { timeout: 8_000 })
	await expect.poll(() => chimes(room)).toBe(rung + 1)
}

test.describe('the sound of a Pantalla', () => {
	let w

	test.beforeEach(async ({ page }) => {
		await login(page)
		w = await world(page, { pantalla: { volume: 100, voice: 'off' } })
	})
	test.afterEach(async () => {
		await w?.cleanup()
	})

	test('with the kiosk\'s option the first llamado sounds with no touch', async ({ browser, page }) => {
		const room = await openDisplay(browser, w)

		await nextLlamadoIsHeard(room, page, w)
		await saysNothingOfSound(room)
	})

	for (const [gesture, make] of [
		['a touch anywhere', (room) => room.touchscreen.tap(5, 5)],
		['a key', (room) => room.keyboard.press('Enter')],
	]) {
		test(`where the browser blocks the sound, ${gesture} is enough and no earlier llamado is announced`, async ({ page }) => {
			const blocked = await launchSoundBlocked()
			try {
				const room = await openDisplay(blocked, w)
				const silent = await callNew(page, w)
				await readsTheFeed(room)

				await make(room)
				await readsTheFeed(room)
				await expect(room.getByRole('status')).toContainText(silent)
				// Not when it came, so the sound was blocked, and not after the gesture either.
				expect(await chimes(room)).toBe(0)

				await nextLlamadoIsHeard(room, page, w)
			} finally {
				await blocked.close()
			}
		})
	}

	test('a Pantalla whose sound is blocked says nothing of it', async ({ page }) => {
		const blocked = await launchSoundBlocked()
		try {
			const room = await openDisplay(blocked, w)
			await callNew(page, w)
			await readsTheFeed(room)

			await saysNothingOfSound(room)
			expect(await chimes(room)).toBe(0)
		} finally {
			await blocked.close()
		}
	})

	test('sound that stops after the page opened plays no Aviso until a touch', async ({ browser, page }) => {
		const room = await openDisplay(browser, w)
		await room.evaluate(() => window.__audio.suspend())

		const silent = await callNew(page, w)
		await expect(room.getByRole('status')).toContainText(silent, { timeout: 8_000 })
		await saysNothingOfSound(room)
		expect(await chimes(room)).toBe(0)

		await room.touchscreen.tap(5, 5)
		await readsTheFeed(room)
		expect(await chimes(room)).toBe(0)
		await nextLlamadoIsHeard(room, page, w)
	})

	test('sound that stops while a llamado waits: that one takes the card with no Aviso', async ({ browser, page }) => {
		const room = await openDisplay(browser, w)
		const card = room.getByRole('status')

		const [heard, silent] = await inOneAnswer(room, async () => [await callNew(page, w), await callNew(page, w)])
		await expect(card).toContainText(heard)
		await expect.poll(() => chimes(room)).toBe(1)
		await room.evaluate(() => window.__audio.suspend())

		await expect(card).toContainText(silent, { timeout: 8_000 })
		await readsTheFeed(room)
		expect(await chimes(room)).toBe(1)
	})

	test('sound that starts again by itself plays the next Aviso with no touch', async ({ browser, page }) => {
		const room = await openDisplay(browser, w)
		await room.evaluate(() => window.__audio.suspend())
		await readsTheFeed(room)

		await room.evaluate(() => window.__audio.resume())
		await nextLlamadoIsHeard(room, page, w)
	})
})
