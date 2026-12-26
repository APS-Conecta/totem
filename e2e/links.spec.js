// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The staff app's own links and the mark of the turno called next can be read: the colour the browser computes for each
// reaches WCAG AA's 4.5:1 for text against what is behind it, on a plain tile and on the one being edited.

const { test, expect } = require('@playwright/test')
const { contrastRatio } = require('../src/lib/color.js')
const { call, chooseVentanilla, issue, login, tileOf, world } = require('./helpers')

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

for (const [section, nameOf] of [
	['totems', () => totem.name],
	['pantallas', () => w.screen.name],
]) {
	test(`${section}: the link «Abrir» can be read, also on the tile being edited`, async ({ page }) => {
		await page.goto(`/apps/totem/admin#${section}`)
		const tile = tileOf(page, nameOf())
		const text = tile.getByRole('link', { name: `Abrir ${nameOf()}` })
		expect(await contrastOf(text)).toBeGreaterThanOrEqual(4.5)

		await tile.getByRole('button', { name: `Editar ${nameOf()}` }).click()
		await expect(tile).toHaveClass(/totem-tile--selected/)
		expect(await contrastOf(text)).toBeGreaterThanOrEqual(4.5)
	})
}

test('the mark «SIGUIENTE» can be read', async ({ page }) => {
	await issue(page, w, false)
	await chooseVentanilla(page, w)

	expect(await contrastOf(page.getByText('SIGUIENTE', { exact: true }))).toBeGreaterThanOrEqual(4.5)
})
