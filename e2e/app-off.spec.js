// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The app switched off and on under the open screens (#298). Nextcloud then answers every address of the app with a
// 404 of its own, which is no word on whether a Pantalla or a Tótem exists. It switches the whole instance, so this
// file is a project of its own that runs once every other spec has ended (playwright.config.js).

const { test, expect } = require('@playwright/test')
const { FEED, call, callNew, chimes, kiosk, login, openDisplay, world } = require('./helpers')

const OFFLINE = 'Sin conexión'
// poll's wait doubles from 2 s to 30 s while the feed fails.
const BACK_ONLINE = { timeout: 35_000 }

/**
 * Switches the app on (POST) or off (DELETE) over HTTP: `occ` runs outside the web server, whose cache it cannot
 * clear. Nextcloud wants the administrator's password with the request itself.
 */
async function switchApp(request, method) {
	const response = await request.fetch('/ocs/v2.php/cloud/apps/totem', {
		method,
		headers: { 'OCS-APIRequest': 'true', Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}` },
	})
	expect(response.ok(), `${method} answered ${response.status()}`).toBe(true)
}

test.describe('with the app switched off', () => {
	let w
	let totem

	test.beforeEach(async ({ page }) => {
		await login(page)
		w = await world(page, { pantalla: { volume: 100, voice: 'off' } })
		totem = await call(page, 'POST', '/apps/totem/totems', { name: `Tótem ${w.prefix}`, servicioIds: [w.servicio.id], printerHost: '', printerPort: 9100 })
	})
	test.afterEach(async ({ page, request }) => {
		await switchApp(request, 'POST')
		await call(page, 'DELETE', `/apps/totem/totems/${totem.id}`)
		await w.cleanup()
	})

	test('a Pantalla keeps its last llamados and a Tótem has no connection, and both go on when it is back', async ({ browser, page, request }) => {
		const earlier = await callNew(page, w)
		const last = await callNew(page, w)
		const room = await openDisplay(browser, w)
		const { patient, screen } = await kiosk(browser, `/apps/totem/totem/${totem.slug}`)
		await patient.clock.install()
		await screen.reload() // the page's timers now run on the installed clock
		const card = screen.getByRole('button', { name: new RegExp(w.servicio.name) })
		await expect(card).toBeVisible()

		await switchApp(request, 'DELETE')
		await expect(room.locator('.d-top')).toContainText(OFFLINE)
		await expect(room.getByRole('status')).toContainText(last)
		await expect(room.locator('.d-list')).toContainText(earlier)
		await patient.clock.fastForward(60_000)
		await expect(screen.getByRole('alert').getByRole('heading')).toHaveText(OFFLINE)

		await switchApp(request, 'POST')
		await expect(room.getByText(OFFLINE)).toBeHidden(BACK_ONLINE)
		await room.waitForResponse(FEED)
		expect(await chimes(room)).toBe(0) // no Aviso for a llamado from before
		await patient.clock.fastForward(60_000)
		await expect(card).toBeVisible()

		const next = await callNew(page, w)
		await expect(room.getByRole('status')).toContainText(next)
		await expect.poll(() => chimes(room)).toBe(1)
	})
})
