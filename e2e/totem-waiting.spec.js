// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Each card of the totem says how many turnos wait in its unidad: the server's number, which comes with the list the
// totem asks for once a minute, and at once after a turno taken at that totem.

const { test, expect } = require('@playwright/test')
const { LIST, call, issue, kiosk, login, takeTurno, world } = require('./helpers')

let w
let kioskTotem

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
	// A totem that offers the world's unidad alone.
	kioskTotem = await call(page, 'POST', '/apps/totem/totems', {
		name: `Tótem ${w.prefix}`,
		servicioIds: [w.servicio.id],
		printerHost: '',
		printerPort: 9100,
	})
})

test.afterEach(async ({ page }) => {
	await call(page, 'DELETE', `/apps/totem/totems/${kioskTotem.id}`).catch(() => {})
	await w.cleanup()
})

const atTotem = (browser) => kiosk(browser, `/apps/totem/totem/${kioskTotem.slug}`)
const facts = (screen) => screen.locator('.t-card .facts > span')

test('the card says the turnos waiting that the server counts', async ({ browser, page }) => {
	const { patient, screen } = await atTotem(browser)
	try {
		// When the Día changes between a turno and the list, neither counts it any more: issue others and look again.
		await expect(async () => {
			await issue(page, w, false)
			await issue(page, w, true)
			await screen.reload()
			await expect(facts(screen)).toHaveText([/^\d+ en espera$/, 'Hasta las 23:59'])
			const { waiting } = await call(page, 'GET', `/apps/totem/console/${w.box.id}/state`)
			expect(waiting.length).toBeGreaterThanOrEqual(2)
			await expect(facts(screen).first()).toHaveText(`${waiting.length} en espera`, { timeout: 1000 })
		}).toPass()
	} finally {
		await patient.close()
	}
})

test('a turno taken at the totem asks for the list at once, and its card says the server\'s number', async ({ browser }) => {
	const { patient, screen } = await atTotem(browser)
	try {
		let asked = 0
		await screen.route(LIST, (route) => {
			asked += 1
			// Another tótem gave one too: 13, not 12.
			return route.fulfill({ json: [{ ...w.servicio, isOpen: true, waiting: asked === 1 ? 11 : 13 }] })
		})
		await screen.reload()
		await expect(facts(screen).first()).toHaveText('11 en espera')

		await takeTurno(screen, w.servicio.name, 'No')
		await expect(screen.locator('.t-ticket')).toContainText(`${w.prefix}-G-001`)
		await expect.poll(() => asked).toBe(2)

		// The ticket screen counts down 8 seconds on its own, then gives the totem back.
		await expect(facts(screen).first()).toHaveText('13 en espera', { timeout: 12_000 })
		expect(asked).toBe(2)
	} finally {
		await patient.close()
	}
})
