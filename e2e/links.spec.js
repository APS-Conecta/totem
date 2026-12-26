// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The staff app's own links and the mark of the turno called next can be read: the colour the browser computes for each
// reaches WCAG AA's 4.5:1 for text against what is behind it, on a plain row and on a highlighted one.

const { test, expect } = require('@playwright/test')
const { contrastRatio } = require('../src/lib/color.js')
const { call, issue, login, world } = require('./helpers')

/** `rgb(r, g, b)`, the form the browser computes an opaque colour in, as `#rrggbb`. */
function hex(colour) {
	const channels = colour.match(/^rgb\((\d+), (\d+), (\d+)\)$/)
	if (!channels) {
		throw new Error(`not an opaque colour: ${colour}`)
	}
	return '#' + channels.slice(1).map((c) => Number(c).toString(16).padStart(2, '0')).join('')
}

/** The contrast of `text`'s computed colour with the first background of its own among it and its ancestors. */
async function contrastOf(text) {
	await expect(text).toBeVisible()
	const { colour, background } = await text.evaluate((element) => {
		let behind = element
		while (getComputedStyle(behind).backgroundColor === 'rgba(0, 0, 0, 0)') {
			behind = behind.parentElement
		}
		return { colour: getComputedStyle(element).color, background: getComputedStyle(behind).backgroundColor }
	})
	return contrastRatio(hex(colour), hex(background))
}

let w
let totem

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
	totem = await call(page, 'POST', '/apps/totem/totems', {
		name: `Tótem ${w.prefix}`,
		servicioIds: [w.servicio.id],
		printerHost: '',
		printerPort: 9100,
	})
})

test.afterEach(async ({ page }) => {
	await call(page, 'DELETE', `/apps/totem/totems/${totem.id}`).catch(() => {})
	await w.cleanup()
})

for (const [link, section, nameOf] of [
	['Abrir tótem', 'totems', () => totem.name],
	['Abrir pantalla', 'pantallas', () => w.screen.name],
]) {
	test(`the link «${link}» can be read, also on the row being edited`, async ({ page }) => {
		await page.goto(`/apps/totem/admin#${section}`)
		const row = page.getByRole('row', { name: new RegExp(nameOf()) })
		const text = row.getByRole('link', { name: link })
		expect(await contrastOf(text)).toBeGreaterThanOrEqual(4.5)

		await row.getByRole('button', { name: nameOf() }).click()
		await expect(row).toHaveClass(/totem-selected/)
		expect(await contrastOf(text)).toBeGreaterThanOrEqual(4.5)
	})
}

test('the mark «SIGUIENTE» can be read', async ({ page }) => {
	await issue(page, w, false)
	await page.goto('/apps/totem/box')
	await page.getByLabel('Ventanilla', { exact: true }).selectOption({ label: w.box.name })

	expect(await contrastOf(page.getByText('SIGUIENTE', { exact: true }))).toBeGreaterThanOrEqual(4.5)
})
