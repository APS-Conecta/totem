// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// How long the ticket's screen stays, and what stands on the home screen of a Tótem with no unidad to offer. The clock
// is paused: it moves only when a test moves it, and it also times the taps.

const { test, expect } = require('@playwright/test')
const { LIST, kiosk, pausedTotem } = require('./helpers')

const HOME = 'Toca la unidad a la que vienes'

/** The Tótem `at`, as pausedTotem() gives it, once its patient has just got the turno `label`. */
async function atTicket(at, { reducedMotion = 'no-preference' } = {}) {
	const { w, patient, totem, card } = at
	await totem.emulateMedia({ reducedMotion })
	await card.click()
	await patient.clock.runFor(500)
	await totem.getByRole('button', { name: 'No', exact: true }).click()
	const label = `${w.prefix}-G-001`
	await expect(totem.getByRole('status')).toContainText(label)
	return { ...at, label, terminar: totem.getByRole('button', { name: 'Terminar', exact: true }), home: totem.getByRole('heading', { name: HOME }) }
}

/** How much of «Terminar» is still full, from 1 to 0. */
const full = (terminar) => terminar.evaluate((button) => button.querySelector('.left').getBoundingClientRect().width / button.clientWidth)

test('the ticket stays eight seconds while «Terminar» empties, and a screen reader hears its number once', async ({ browser, page }) => {
	const at = await pausedTotem(browser, page)
	const { w, patient, totem } = at
	const region = totem.getByRole('status')
	try {
		// A screen reader announces what changes in a region that was on the page before the ticket.
		await expect(region).toHaveCount(1)
		await expect(region).toBeEmpty()
		await region.evaluate((status) => {
			window.__said = []
			new MutationObserver(() => {
				window.__said.push(status.textContent)
			}).observe(status, { subtree: true, childList: true, characterData: true })
		})
		const { label, terminar, home } = await atTicket(at)
		const said = await totem.evaluate(() => window.__said)
		expect(said, 'what a screen reader says').toHaveLength(1)
		expect(said[0]).toContain(label)
		expect(said[0]).toContain('Retira tu ticket y espera tu llamado.')
		expect((await totem.locator('body').ariaSnapshot()).split(label), 'the number on the page').toHaveLength(2)
		expect(await full(terminar)).toBeCloseTo(1, 1)

		await patient.clock.runFor(4000)
		await expect.poll(() => full(terminar)).toBeLessThan(0.55)
		expect(await full(terminar)).toBeGreaterThan(0.3)
		await patient.clock.runFor(3000)
		await expect.poll(() => full(terminar)).toBeLessThan(0.02)
		await patient.clock.runFor(999)
		await expect(region).toContainText(label)
		expect(await totem.evaluate(() => window.__said), 'nothing said since').toEqual(said)

		await patient.clock.runFor(1)
		await expect(home).toBeVisible()
		await expect(region).toBeEmpty()
	} finally {
		await patient.close()
		await w.cleanup()
	}
})

test('«Terminar» goes home at once, but not with the second tap of the answer\'s double tap', async ({ browser, page }) => {
	const { w, patient, totem, card, label, terminar, home } = await atTicket(await pausedTotem(browser, page))
	try {
		await terminar.click()
		await expect(totem.getByRole('status')).toContainText(label)
		await patient.clock.runFor(499)
		await terminar.click()
		await expect(totem.getByRole('status')).toContainText(label)

		await patient.clock.runFor(1)
		await terminar.click()
		await expect(home).toBeVisible()

		// As after any way home, the card under that tap's double answers only once the window is over.
		await card.click()
		await expect(home).toBeVisible()
		await patient.clock.runFor(500)
		await card.click()
		await expect(totem.getByRole('heading', { level: 1 })).toHaveText(w.servicio.name)

		// The ticket's eight seconds ended with it: they do not take the next patient home.
		await patient.clock.runFor(8000)
		await expect(totem.getByRole('heading', { level: 1 })).toHaveText(w.servicio.name)
	} finally {
		await patient.close()
		await w.cleanup()
	}
})

test('under reduced motion «Terminar» does not animate, and the ticket still leaves after eight seconds', async ({ browser, page }) => {
	const { w, patient, terminar, home } = await atTicket(await pausedTotem(browser, page), { reducedMotion: 'reduce' })
	try {
		for (const ms of [0, 4000, 3000]) {
			await patient.clock.runFor(ms)
			expect(await full(terminar)).toBeCloseTo(1, 1)
			expect(await terminar.evaluate((button) => button.querySelector('.left').getAnimations().length)).toBe(0)
		}
		await patient.clock.runFor(1000)
		await expect(home).toBeVisible()
	} finally {
		await patient.close()
		await w.cleanup()
	}
})

test('a totem with no unidad to offer says so once the server has said it, until a list brings one', async ({ browser }) => {
	const { patient, screen } = await kiosk(browser, '/apps/totem/totem')
	try {
		let answer
		const listed = new Promise((resolve) => {
			answer = resolve
		})
		await patient.clock.install()
		await screen.route(LIST, async (route) => route.fulfill({ json: await listed }))
		await screen.reload()
		const empty = screen.getByRole('heading', { name: 'Aún no hay unidades' })
		await expect(screen.getByRole('heading', { name: HOME })).toBeVisible()
		await expect(empty).toHaveCount(0)

		answer([])
		await expect(empty).toBeVisible()
		await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Bienvenido')

		await screen.unroute(LIST)
		await screen.route(LIST, (route) => route.fulfill({ json: [{ id: 1, name: 'Farmacia', prefix: 'FAR', color: '#1b7f4b', opens: '08:00', closes: '20:00', isOpen: true, waiting: 0 }] }))
		await patient.clock.runFor(60_000)
		await expect(screen.getByRole('button', { name: /Farmacia/ })).toBeVisible()
		await expect(empty).toHaveCount(0)
	} finally {
		await patient.close()
	}
})
