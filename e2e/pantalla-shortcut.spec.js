// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// «Sonido desde el encendido»: the editor of a pantalla gives the command that opens it in Chrome with sound.

const { test, expect } = require('@playwright/test')
const { login, world } = require('./helpers')

const sidebarOf = (page) => page.getByRole('complementary')
const commandOf = (page) => sidebarOf(page).getByLabel('Sonido desde el encendido')
const copyButton = (page, says) => sidebarOf(page).getByRole('button', { name: says, exact: true })
let w

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
	await page.goto('/apps/totem/admin#pantallas')
	await page.getByRole('row', { name: new RegExp(w.screen.name) }).getByRole('button', { name: w.screen.name }).click()
})

test.afterEach(async () => {
	await w.cleanup()
})

test('the command holds the address the browser shows for that pantalla, and «Copiar» copies exactly it', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write'])
	const [display] = await Promise.all([context.waitForEvent('page'), sidebarOf(page).getByRole('link', { name: 'Abrir pantalla' }).click()])
	await display.waitForURL(new RegExp(`/display/${w.screen.slug}$`))
	const command = `chrome --kiosk --autoplay-policy=no-user-gesture-required "${display.url()}"`
	await display.close()
	await expect(commandOf(page)).toHaveText(command)

	await page.bringToFront()
	await copyButton(page, 'Copiar').click()

	await expect(copyButton(page, 'Copiado')).toBeVisible()
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command)
})

test('without https the browser refuses: the button says so and one click selects the whole command', async ({ page }) => {
	// What a page on such an address finds.
	await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))

	await copyButton(page, 'Copiar').click()

	await expect(copyButton(page, 'No se pudo copiar')).toBeVisible()
	await commandOf(page).click()
	expect(await page.evaluate(() => String(getSelection()))).toBe(await commandOf(page).textContent())
})

test('a pantalla that is not saved yet has no command', async ({ page }) => {
	await expect(commandOf(page)).toBeVisible()

	await page.getByRole('button', { name: 'Nueva pantalla' }).click()

	await expect(sidebarOf(page).getByRole('heading', { name: 'Nueva pantalla' })).toBeVisible()
	await expect(commandOf(page)).toHaveCount(0)
	await expect(copyButton(page, 'Copiar')).toHaveCount(0)
})

test('«Guardar pantalla» stays in view at either end of an editor that holds the command', async ({ page }) => {
	await page.setViewportSize({ width: 1366, height: 768 })
	const save = sidebarOf(page).getByRole('button', { name: 'Guardar pantalla' })

	for (const toEnd of [false, true]) {
		const hidden = await sidebarOf(page).evaluate((sidebar, end) => {
			sidebar.scrollTop = end ? sidebar.scrollHeight : 0
			return sidebar.scrollHeight - sidebar.clientHeight
		}, toEnd)
		expect(hidden, 'the editor scrolls').toBeGreaterThan(100)
		await expect(save).toBeInViewport({ ratio: 1 })
	}
})
