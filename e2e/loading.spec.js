// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// What Tótem shows while a person waits: aps-common's startup screen in every page until the app starts, with a line
// that says it could not after 20 s, and aps-common's spinner while the statistics load.

const { test, expect } = require('@playwright/test')
const { APP_SCRIPTS, STATS, login, world } = require('./helpers')

const FAILURE = '«Tótem» no se pudo cargar. Recarga la página y, si sigue igual, avisa al administrador.'

let w

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
})

test.afterEach(async ({ page }) => {
	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await w.cleanup()
})

/** How far the middle of `inner` is from the middle of the box between `top` and `bottom`, across and down. */
function offCentre(inner, { left, right, top, bottom }) {
	return Math.max(
		Math.abs(inner.x + inner.width / 2 - (left + right) / 2),
		Math.abs(inner.y + inner.height / 2 - (top + bottom) / 2),
	)
}

// The kiosk and the display have no Nextcloud bars: their startup screen is the whole window.
for (const { name, path, mount, started, width, height, whole } of [
	{ name: 'the kiosk', path: () => '/apps/totem/totem', mount: '#totem-totem', started: '.t-head', width: 1080, height: 1920, whole: true },
	{ name: 'the display', path: () => `/apps/totem/display/${w.screen.slug}`, mount: '#totem-display', started: '.d-top', width: 1920, height: 1080, whole: true },
	{ name: 'the ventanilla', path: () => '/apps/totem/box', mount: '#totem-staff', started: '.totem-pane', width: 1440, height: 900, whole: false },
]) {
	test(`${name} shows the startup screen at once, says after 20 s that it could not load, and the app replaces both`, async ({ page }) => {
		await page.setViewportSize({ width, height })
		await page.route(APP_SCRIPTS, (route) => route.abort())
		const opened = Date.now()
		await page.goto(path(), { waitUntil: 'domcontentloaded' })
		const screen = page.locator(`${mount} > .aps-startup`)
		const line = screen.locator('[role="alert"]')
		await expect(screen.getByRole('status')).toBeVisible()
		await expect(line).toBeHidden()
		await expect(line).toHaveText(FAILURE)
		if (whole) {
			expect(await screen.boundingBox()).toEqual({ x: 0, y: 0, width, height })
			expect(offCentre(await screen.getByRole('status').boundingBox(), { left: 0, right: width, top: 0, bottom: height })).toBeLessThanOrEqual(1)
		}

		await expect(line).toBeVisible({ timeout: 30_000 })
		expect(Date.now() - opened).toBeGreaterThanOrEqual(20_000)

		await page.unroute(APP_SCRIPTS)
		await page.reload()
		await expect(page.locator(started)).toBeVisible()
		await expect(page.locator('.aps-startup')).toHaveCount(0)
		await expect(page.getByText(FAILURE)).toHaveCount(0)
	})
}

test('the statistics wait on the shared spinner, in the middle of the room their title leaves, with no text', async ({ page }) => {
	await page.route(STATS, () => {}) // never answered
	await page.goto('/apps/totem/estadisticas')
	const main = page.getByRole('main')
	const spinner = main.getByRole('img', { name: 'Cargando las estadísticas…', exact: true })
	const ring = spinner.locator('svg')
	await expect(ring).toBeVisible()
	// The ring a person sees takes 32 px of it.
	await expect(ring).toHaveAttribute('width', '38')
	await expect(main.getByText('Cargando').filter({ visible: true })).toHaveCount(0)

	const area = await main.boundingBox()
	const title = await main.locator('.totem-pane__head').boundingBox()
	const note = await main.locator('.totem-pane__note').boundingBox()
	expect(note.y + note.height, 'the view fills the window').toBeGreaterThan(area.y + area.height - 60)
	expect(offCentre(await ring.boundingBox(), { left: title.x, right: title.x + title.width, top: title.y + title.height, bottom: note.y })).toBeLessThanOrEqual(1)

	await page.unroute(STATS)
	await main.getByRole('button', { name: 'Actualizar' }).click()
	await expect(main.locator('.totem-stats__cols')).toBeVisible()
	await expect(spinner).toHaveCount(0)
})
