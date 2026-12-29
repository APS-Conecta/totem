// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The staff app takes the whole window: each section reaches its edge, whatever its width, and on a phone the menu is a
// row above the section. The longest name of a unidad stays inside what holds it.

const { test, expect } = require('@playwright/test')
const { LONG_WORD, SECTIONS, call, chooseVentanilla, closeEditor, issue, login, menu, nextPrefix, onEachView, sidebarOf, textInside, tileOf, titleOf, world } = require('./helpers')

let w
let long
let totem

// `w`'s ventanilla helps `long`, a unidad whose name is one word of 60 characters. The lists show these two alone.
test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
	const prefix = nextPrefix()
	long = await call(page, 'POST', '/apps/totem/servicios', { name: prefix + LONG_WORD.slice(4), prefix, color: '#1f5fbf', opens: '00:00', closes: '23:59', dailyQuota: null })
	await call(page, 'PUT', `/apps/totem/boxes/${w.box.id}`, { name: w.box.name, servicioIds: [w.servicio.id, long.id] })
	totem = await call(page, 'POST', '/apps/totem/totems', { name: `Tótem ${w.prefix}`, servicioIds: [w.servicio.id], printerHost: '', printerPort: 9100 })

	const own = (servicios) => servicios.filter(({ id }) => [w.servicio.id, long.id].includes(id))
	await page.route(/\/apps\/totem\/servicios$/, async (route) => {
		const response = await route.fetch()
		await route.fulfill({ response, json: own(await response.json()) })
	})
	await page.route(/\/apps\/totem\/console\/boxes$/, async (route) => {
		const response = await route.fetch()
		const overview = await response.json()
		await route.fulfill({ response, json: { ...overview, servicios: own(overview.servicios) } })
	})
})

test.afterEach(async ({ page }) => {
	await page.unrouteAll({ behavior: 'wait' })
	await w.cleanup()
	await call(page, 'DELETE', `/apps/totem/totems/${totem.id}`)
	await call(page, 'PUT', `/apps/totem/servicios/${long.id}`, { ...long, active: false })
})

/** How far the section's header, and the last column of what stands under it, are from the menu and from the right. */
function roomBeside(page) {
	return page.locator('.totem-pane').evaluate((pane) => {
		const boxOf = (element) => element.getBoundingClientRect()
		const end = Math.min(innerWidth, ...[...document.querySelectorAll('.app-sidebar')].map((sidebar) => boxOf(sidebar).left))
		const header = boxOf(pane.querySelector('header'))
		const under = [...pane.querySelector('.totem-tiles, .totem-box__work, .totem-stats__cols').children]
		return {
			start: header.left - boxOf(document.querySelector('#app-navigation-vue')).right,
			header: end - header.right,
			under: end - Math.max(...under.map((child) => boxOf(child).right)),
		}
	})
}

for (const [width, height] of [[1440, 900], [1920, 1080]]) {
	test(`at ${width}×${height} every section reaches the edge of the window, with the editor open and closed`, async ({ page }) => {
		await page.setViewportSize({ width, height })
		const reaches = async (view) => {
			const room = await roomBeside(page)
			for (const [side, pixels] of Object.entries(room)) {
				// The inset is 32 px, 50 on the side of the button that hides the menu; the window's frame is 8.
				expect(pixels, `${view}, ${side}`).toBeGreaterThanOrEqual(16)
				expect(pixels, `${view}, ${side}`).toBeLessThanOrEqual(58)
			}
		}

		await onEachView(page, w, async (view) => {
			await expect(page.getByRole('link', { name: 'Abrir tótem', exact: true }), view).toHaveCount(0)
			const editor = sidebarOf(page)
			if (['Unidades y ventanillas', 'Pantallas', 'Tótems'].includes(view)) {
				await expect(editor).toBeVisible()
				await expect.poll(async () => (await editor.boundingBox()).x + (await editor.boundingBox()).width).toBeLessThanOrEqual(width)
				await reaches(`${view}, editor open`)
				await closeEditor(page)
				await expect(editor).toHaveCount(0)
			}
			await reaches(view)

			const wide = await page.locator('.totem-pane__titles p, .totem-pane__note').evaluateAll((paragraphs) => paragraphs
				.filter((paragraph) => {
					const pen = document.createElement('canvas').getContext('2d')
					pen.font = getComputedStyle(paragraph).font
					return paragraph.getBoundingClientRect().width > pen.measureText('0'.repeat(80)).width + 1
				})
				.map((paragraph) => paragraph.textContent))
			expect(wide, `${view}: a paragraph keeps its line length`).toEqual([])
		})
	})
}

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

	test('no section scrolls sideways', async ({ page }) => {
		await issue(page, { servicio: long }, true)
		await onEachView(page, w, async (view) => {
			await expect(page.getByRole('link', { name: 'Abrir tótem', exact: true }), view).toHaveCount(0)
			for (const box of ['html', '.app-content', '.totem-pane']) {
				expect(await page.locator(box).evaluate((element) => element.scrollWidth - element.clientWidth), `${view}, ${box}`).toBe(0)
			}
		})
	})

	test('the menu is a row above the section, and a finger reaches its five entries', async ({ page }) => {
		await page.goto('/apps/totem/box')
		await expect(titleOf(page, SECTIONS[0].title)).toBeVisible()
		await expect(menu(page)).toBeVisible()
		await expect(menu(page).getByRole('link')).toHaveCount(SECTIONS.length)
		const row = await menu(page).boundingBox()
		expect(row.height).toBeLessThan(80)
		expect(row.y + row.height).toBeLessThanOrEqual((await titleOf(page, SECTIONS[0].title).boundingBox()).y)

		for (const { link, title: name } of [...SECTIONS.slice(1), SECTIONS[0]]) {
			const entry = menu(page).getByRole('link', { name: link })
			await entry.tap()
			await expect(titleOf(page, name)).toBeVisible()
			await expect(entry).toHaveAttribute('aria-current', 'page')
			await expect(entry).toBeInViewport({ ratio: 1 })
			expect((await entry.boundingBox()).height, link).toBeGreaterThanOrEqual(48)
		}
		await page.goto(SECTIONS[4].path)
		await page.reload()
		await expect(menu(page).getByRole('link', { name: SECTIONS[4].link, exact: true })).toBeInViewport({ ratio: 1 })
	})
})

for (const [width, height] of [[390, 844], [1440, 900]]) {
	test(`at ${width}×${height} the longest name of a unidad stays inside its tiles and the header of «Atender»`, async ({ page }) => {
		await page.setViewportSize({ width, height })
		await issue(page, { servicio: long }, false)
		await page.goto('/apps/totem/admin#servicios')
		const tile = tileOf(page, w.servicio.name)
		const helps = tile.getByText(`También ${long.name}`)
		await expect(helps).toBeVisible()
		expect(await textInside(helps, tile)).toBe(true)

		await chooseVentanilla(page, w)
		const names = page.locator('.totem-pane').getByText(`${w.servicio.name}, ${long.name}`)
		await expect(names).toBeVisible()
		expect(await textInside(names, page.locator('.totem-pane__head'))).toBe(true)

		const shown = page.locator('.totem-box__shown p').filter({ hasText: long.name })
		await expect(shown).toBeVisible()
		expect(await textInside(shown, page.locator('.totem-box__turno'))).toBe(true)
	})
}
