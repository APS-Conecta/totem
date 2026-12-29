// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The Pantalla after a feed outage (#36): the first answer when the feed comes back carries every
// llamado made meanwhile. It shows them all but plays one Aviso, for the newest; later answers
// announce each new llamado. The outage is the page's own feed requests failing (page.route), the
// llamados are made through the console API, and the Avisos are counted as chimes (openDisplay).
// The address of no Pantalla is no outage (#230): its own test is the last one. What a llamado changes on the
// screen itself, the frame that pulses, the lists and the turns that llamados take on the card, has its tests here too.
//
// The Pantalla has sound but no voice, so an Aviso is the chime alone. The announcer rings a queued
// chime 2.4 s after the one before it (the chime's 2.2 s plus 200 ms), so a count still unchanged
// after AVISO_GAP_MS has no Aviso waiting behind it.

const { test, expect } = require('@playwright/test')
const { FEED, call, callNew, chimes, inOneAnswer, launchSoundBlocked, login, openDisplay, secondVentanilla, world } = require('./helpers')

const OFFLINE = 'Sin conexión'
const MISSING = 'Esta pantalla no existe. Revisa la dirección en Tótem, Pantallas.'
const AVISO_GAP_MS = 3_000
// poll's backoff doubles from 2 s while the feed fails, so the answer after an outage can take a while.
const BACK_ONLINE = { timeout: 20_000 }

/** Fails `room`'s feed requests until restoreFeed. */
const failFeed = (room, options) => room.route(FEED, (route) => route.abort(), options)

/** Fails them as failFeed does, and waits for the Pantalla to say so. */
async function cutFeed(room, options) {
	await failFeed(room, options)
	await expect(room.getByText(OFFLINE)).toBeVisible({ timeout: 10_000 })
}

const restoreFeed = (room) => room.unroute(FEED)

/** Waits out the announcer's queue and answers the chimes rung by then. */
async function settledChimes(room) {
	await room.waitForTimeout(AVISO_GAP_MS)
	return chimes(room)
}

test.describe('the Pantalla after a feed outage', () => {
	let w

	test.beforeEach(async ({ page }) => {
		await login(page)
		w = await world(page, { pantalla: { volume: 100, voice: 'off' } })
	})
	test.afterEach(async () => {
		await w?.cleanup()
	})

	test('the llamados made during an outage play one Aviso, for the newest', async ({ browser, page }) => {
		const before = await callNew(page, w)
		const room = await openDisplay(browser, w)
		const card = room.getByRole('status')
		await expect(card).toContainText(before)

		await cutFeed(room)
		await expect(card).toContainText(before)
		await expect(room.locator('.d-top')).toContainText(OFFLINE)
		const missed = [await callNew(page, w), await callNew(page, w), await callNew(page, w)]
		await restoreFeed(room)

		await expect(card).toContainText(missed[2], BACK_ONLINE)
		await expect(room.getByText(OFFLINE)).toBeHidden()
		const list = room.locator('.d-list')
		await expect(list).toContainText(missed[0])
		await expect(list).toContainText(missed[1])
		await expect(list).toContainText(before)
		await expect.poll(() => chimes(room)).toBe(1)
		expect(await settledChimes(room)).toBe(1)

		// Back to normal: the next llamado is heard.
		const next = await callNew(page, w)
		await expect(card).toContainText(next, { timeout: 8_000 })
		await expect.poll(() => chimes(room)).toBe(2)
		expect(await settledChimes(room)).toBe(2)
	})

	test('a llamado made during one failed poll plays its Aviso', async ({ browser, page }) => {
		const room = await openDisplay(browser, w)
		const card = room.getByRole('status')

		await cutFeed(room, { times: 1 })
		const heard = await callNew(page, w)

		await expect(card).toContainText(heard, BACK_ONLINE)
		await expect.poll(() => chimes(room)).toBe(1)
		expect(await settledChimes(room)).toBe(1)
	})

	test('opening a Pantalla on llamados already made plays no Aviso', async ({ browser, page }) => {
		const shown = await callNew(page, w)
		const room = await openDisplay(browser, w)

		await expect(room.getByRole('status')).toContainText(shown)
		expect(await settledChimes(room)).toBe(0)
	})

	test('the llamados made during an outage play nothing while the browser blocks the sound', async ({ page }) => {
		const blocked = await launchSoundBlocked()
		try {
			const room = await openDisplay(blocked, w)

			await cutFeed(room)
			const missed = [await callNew(page, w), await callNew(page, w)]
			await restoreFeed(room)

			await expect(room.getByRole('status')).toContainText(missed[1], BACK_ONLINE)
			expect(await settledChimes(room)).toBe(0)
		} finally {
			await blocked.close()
		}
	})
})

for (const [reducedMotion, animation] of [['no-preference', 'ring'], ['reduce', 'none']]) {
	test(`a new llamado has a frame in its unidad's colour for six seconds, animated ${animation} (reduced motion: ${reducedMotion})`, async ({ browser, page }) => {
		await login(page)
		const w = await world(page)
		try {
			await callNew(page, w)
			const room = await openDisplay(browser, w)
			await room.emulateMedia({ reducedMotion })
			const card = room.getByRole('status')
			const frame = () => card.evaluate((el) => {
				const { animationName, boxShadow, content } = getComputedStyle(el, '::after')
				return content === 'none' ? null : { animationName, boxShadow }
			})
			// The llamado it opened on is not new.
			expect(await frame()).toBeNull()

			const called = await callNew(page, w)
			await expect(card).toContainText(called, { timeout: 8_000 })
			const shown = Date.now()
			// The world's unidad colour, #0b6e69.
			expect(await frame()).toMatchObject({ animationName: animation, boxShadow: expect.stringContaining('rgb(11, 110, 105)') })
			await expect.poll(frame, { timeout: 10_000 }).toBeNull()
			expect(Date.now() - shown).toBeGreaterThan(4_000)
		} finally {
			await w.cleanup()
		}
	})
}

test('a re-llamado moves its turno from the list to the call, with one row for each turno', async ({ browser, page }) => {
	await login(page)
	const w = await world(page)
	const other = await secondVentanilla(page, w)
	try {
		const first = await callNew(page, w)
		const second = await callNew(page, other)
		const room = await openDisplay(browser, w)
		const card = room.getByRole('status')
		const rows = room.locator('.d-row')
		await expect(card).toContainText(second)
		await expect(rows).toHaveText([new RegExp(first)])

		await call(page, 'POST', `/apps/totem/console/${w.box.id}/recall`)
		await expect(card).toContainText(first, { timeout: 8_000 })
		await expect(card).toContainText(w.box.name)
		await expect(rows).toHaveText([new RegExp(second)])
	} finally {
		await other.cleanup()
		await w.cleanup()
	}
})

test.describe('llamados that arrive while another has the card', () => {
	let w
	let before
	let room
	let card

	test.beforeEach(async ({ browser, page }) => {
		await login(page)
		w = await world(page)
		before = await callNew(page, w)
		room = await openDisplay(browser, w)
		card = room.getByRole('status')
		await room.clock.install()
		await room.reload() // the page's timers now run on the installed clock
		await expect(card).toContainText(before)
	})
	test.afterEach(async () => {
		await w?.cleanup()
	})

	/** Makes the llamados of `make` in one answer of the feed, on a clock that only the test moves from here on. */
	async function arrive(make) {
		const labels = await inOneAnswer(room, async () => {
			const made = await make()
			await room.clock.pauseAt(await room.evaluate(() => Date.now() + 1000))
			return made
		})
		await expect(card).toContainText(labels[0])
		return labels
	}

	/** The turno on the card, and those of the two lists from the top. */
	async function shows(onCard, next, last) {
		await expect(card).toContainText(onCard)
		await expect(room.getByRole('heading', { name: 'Enseguida' })).toHaveCount(next.length > 0 ? 1 : 0)
		await expect(room.locator('.d-next .d-label')).toHaveText(next)
		await expect(room.locator('.d-row:not(.d-next) .d-label')).toHaveText(last)
	}

	test('five in one answer have the card in order, six seconds each with no sound, and three wait under «Enseguida»', async ({ page }) => {
		const labels = await arrive(async () => {
			const made = []
			for (let i = 0; i < 5; i++) {
				made.push(await callNew(page, w))
			}
			return made
		})

		for (const [i, label] of labels.entries()) {
			const last = [before, ...labels.slice(0, i)].reverse()
			await shows(label, labels.slice(i + 1, i + 4), last)
			await expect(card).toHaveClass(/pulse/)
			await room.clock.runFor(5_900)
			await shows(label, labels.slice(i + 1, i + 4), last)
			await room.clock.runFor(100)
		}
		// The last one stays, no longer new.
		await shows(labels[4], [], [before, ...labels.slice(0, 4)].reverse())
		await expect(card).not.toHaveClass(/pulse/)
	})

	test('«Llamar de nuevo» on a turno that waits adds no second row, and it has the card once', async ({ page }) => {
		const recall = () => call(page, 'POST', `/apps/totem/console/${w.box.id}/recall`)
		const [first, second] = await arrive(async () => {
			const made = [await callNew(page, w), await callNew(page, w)]
			await recall()
			return made
		})
		await shows(first, [second], [before])

		// Once more, in an answer of its own.
		await recall()
		await Promise.all([room.waitForResponse(FEED), room.clock.runFor(2_000)])
		await room.clock.runFor(3_900)
		await shows(first, [second], [before])

		await room.clock.runFor(100)
		await shows(second, [], [first, before])
		await expect(card).toHaveClass(/pulse/)
		await room.clock.runFor(6_000)
		await shows(second, [], [first, before])
		await expect(card).not.toHaveClass(/pulse/)
	})

	test('after an outage the missed ones go to «Últimos llamados» and the newest waits; a reload shows it with nothing waiting', async ({ page }) => {
		const [first, second] = await arrive(async () => [await callNew(page, w), await callNew(page, w)])
		await failFeed(room)
		await room.clock.runFor(2_000)
		await expect(room.getByText(OFFLINE)).toBeVisible()
		const missed = [await callNew(page, w), await callNew(page, w), await callNew(page, w)]
		await shows(first, [second], [before])

		await restoreFeed(room)
		// The page asks again 4 s after the failure, as the second one takes the card.
		await room.clock.runFor(4_000)
		await shows(second, [missed[2]], [missed[1], missed[0], first, before])
		await room.clock.runFor(6_000)
		await shows(missed[2], [], [missed[1], missed[0], second, first, before])

		const waits = await callNew(page, w)
		await room.reload()
		await shows(waits, [], [...missed].reverse().concat(second, first, before))
		await expect(card).not.toHaveClass(/pulse/)
	})
})

test('the address of no Pantalla says so, and shows the Pantalla created there without a reload', async ({ browser, page }) => {
	await login(page)
	const w = await world(page)
	const { name, slug, servicioIds, volume, voice } = w.screen
	const create = () => call(page, 'POST', '/apps/totem/pantallas', { name, servicioIds, volume, voice })
	const remove = (id) => call(page, 'DELETE', `/apps/totem/pantallas/${id}`)
	let created
	try {
		await remove(w.screen.id)
		const room = await openDisplay(browser, w)
		const notice = room.getByText(MISSING)
		for (const [width, height] of [[1080, 1920], [1920, 1080]]) {
			await room.setViewportSize({ width, height })
			await expect(notice).toBeInViewport({ ratio: 1 })
		}
		await expect(room.getByText('Sin conexión')).toHaveCount(0)

		created = await create()
		expect(created.slug).toBe(slug)
		const called = await callNew(page, w)
		await expect(room.getByRole('status')).toContainText(called, BACK_ONLINE)
		await expect(notice).toBeHidden()
	} finally {
		if (created) {
			await remove(created.id)
		}
		await w.cleanup()
	}
})
