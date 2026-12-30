// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// «Unidades y ventanillas»: one tile per unidad with a row per ventanilla, and an editor that shows the Tótem's card while
// the person types and keeps «Guardar unidad» in view. On a wide window every configuration section opens its first item by itself.

const { test, expect } = require('@playwright/test')
const { LONG_NAME, call, closeEditor, login, nameField, openUnidad, rowOf, sidebarOf, tileOf, world } = require('./helpers')

const saveButton = (page) => sidebarOf(page).locator('button[type="submit"]')

/**
 * Every editor opened from here on stays on its way in: the function returned ends the slide of the one that is open.
 * NcAppSidebar gives its title the focus at that moment.
 *
 * @param page
 */
async function holdSlide(page) {
	await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
		const style = document.createElement('style')
		style.textContent = '.slide-right-enter-active { transition-duration: 600s !important; }'
		document.head.append(style)
	}))
	return async () => {
		await expect.poll(() => sidebarOf(page).evaluate((sidebar) => {
			const slide = sidebar.getAnimations()
			slide.forEach((animation) => animation.finish())
			return slide.length
		})).toBeGreaterThan(0)
		await expect(sidebarOf(page)).not.toHaveClass(/slide-right-enter/)
	}
}

test.describe('a unidad', () => {
	let w

	test.beforeEach(async ({ page }) => {
		await login(page)
		w = await world(page)
	})

	test.afterEach(async ({ page }) => {
		await page.unrouteAll({ behavior: 'ignoreErrors' })
		await w.cleanup()
	})

	test('its tile is of its colour, with the name and the prefix in the text that reads on it', async ({ page }) => {
		await page.goto('/apps/totem/admin#servicios')

		const header = tileOf(page, w.servicio.name).locator('header')
		await expect(header).toHaveCSS('background-color', 'rgb(11, 110, 105)')
		await expect(header.getByRole('heading', { name: w.servicio.name })).toHaveCSS('color', 'rgb(255, 255, 255)')
		await expect(header.getByText(w.prefix, { exact: true })).toHaveCSS('color', 'rgb(255, 255, 255)')
	})

	async function openEditor(page) {
		await page.goto('/apps/totem/admin#servicios')
		await openUnidad(page, w.servicio.name)
	}

	test('its editor shows the Tótem\'s card, which follows the name, the prefix, the colour and the hours before they are saved', async ({ page }) => {
		await openEditor(page)
		const card = sidebarOf(page).locator('.t-card')
		const block = card.locator('.pre')
		await expect(card).toContainText(w.servicio.name)
		await expect(block).toHaveText(w.prefix)
		await expect(card).toContainText('Hasta las 23:59')

		await nameField(page).fill('Toma de Muestras de Niños')
		await sidebarOf(page).getByLabel('Prefijo').fill('wwww')
		await sidebarOf(page).getByRole('radio', { name: 'Amarillo' }).check()
		await sidebarOf(page).getByLabel('Cierra').fill('13:45')

		await expect(card).toContainText('Toma de Muestras de Niños')
		await expect(block).toHaveText('WWWW')
		await expect(block).toHaveCSS('background-color', 'rgb(242, 194, 48)')
		await expect(card).toContainText('Hasta las 13:45')
		// Every text of the card fits inside it.
		await expect.poll(() => card.evaluate((element) => {
			const edge = element.getBoundingClientRect()
			return [...element.querySelectorAll('.pre, .pre .room > span, .name, .facts')].filter((text) => {
				const box = text.getBoundingClientRect()
				return box.left < edge.left || box.right > edge.right || box.top < edge.top || box.bottom > edge.bottom || text.scrollWidth > text.clientWidth + 1
			}).map((text) => text.className || text.textContent)
		})).toEqual([])
		expect((await call(page, 'GET', '/apps/totem/servicios')).find(({ id }) => id === w.servicio.id)).toMatchObject({ name: w.servicio.name, prefix: w.prefix, closes: '23:59' })
	})

	test('its editor offers eight colours and any other, and warns about one where no text can be read', async ({ page }) => {
		await openEditor(page)
		const colours = sidebarOf(page).getByRole('group', { name: 'Color', exact: true })
		const warning = colours.getByRole('alert')
		await expect(colours.getByRole('radio')).toHaveCount(8)

		await colours.getByLabel('Otro color').fill('#6f7f8f')
		await expect(warning).toHaveText('Contraste 4,1:1. Elige un color más oscuro o más claro.')
		await expect(sidebarOf(page).locator('.t-card .pre')).toHaveCSS('background-color', 'rgb(111, 127, 143)')

		await colours.getByRole('radio', { name: 'Morado' }).check()
		await expect(colours.getByRole('status')).toHaveText(/^Contraste /)
		await expect(warning).toHaveCount(0)
		await saveButton(page).click()
		await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
		expect((await call(page, 'GET', '/apps/totem/servicios')).find(({ id }) => id === w.servicio.id).color).toBe('#6b3fa0')
	})

	test('its editor takes a name of 60 characters and no more', async ({ page }) => {
		await openEditor(page)
		const name = `${LONG_NAME.slice(0, 54)}${w.servicio.name.slice(-6)}`

		await nameField(page).fill('')
		await nameField(page).pressSequentially(name + 'x')
		await expect(nameField(page)).toHaveValue(name)
		await saveButton(page).click()

		await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
		expect((await call(page, 'GET', '/apps/totem/servicios')).find(({ id }) => id === w.servicio.id).name).toBe(name)
	})

	for (const [width, height] of [[1366, 600], [360, 640]]) {
		test(`at ${width}x${height} its editor keeps «Guardar unidad», and why it was refused, in view at either end`, async ({ page }) => {
			await page.setViewportSize({ width, height })
			await openEditor(page)
			await page.route(/\/apps\/totem\/servicios\/\d+$/, (route) => route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ message: 'Ese nombre ya está en uso.' }) }))
			const scrollTo = (end) => sidebarOf(page).evaluate((sidebar, toEnd) => {
				sidebar.scrollTop = toEnd ? sidebar.scrollHeight : 0
				return sidebar.scrollHeight - sidebar.clientHeight
			}, end)

			for (const end of [false, true]) {
				expect(await scrollTo(end), 'the editor scrolls').toBeGreaterThan(100)
				await expect(saveButton(page)).toBeInViewport({ ratio: 1 })
			}
			await scrollTo(false)
			await saveButton(page).click()
			await expect(sidebarOf(page).getByRole('alert')).toHaveText('Ese nombre ya está en uso.')
			await expect(sidebarOf(page).getByRole('alert')).toBeInViewport({ ratio: 1 })
			await expect(saveButton(page)).toBeInViewport({ ratio: 1 })
		})
	}
})

test.describe('the ventanillas of a unidad', () => {
	let w

	test.beforeEach(async ({ page }) => {
		await login(page)
		w = await world(page)
	})

	test.afterEach(() => w.cleanup())

	test('are rows that open with the keyboard and say which one is open', async ({ page }) => {
		await page.setViewportSize({ width: 1180, height: 800 })
		await page.goto('/apps/totem/admin#servicios')
		const row = rowOf(page, w.servicio.name, w.box.name)
		await expect(row).toHaveAttribute('aria-pressed', 'false')

		await row.focus()
		await page.keyboard.press('Enter')

		await expect(sidebarOf(page).getByRole('heading', { name: w.box.name, exact: true })).toBeVisible()
		await expect(sidebarOf(page).getByText(`Editar ventanilla de ${w.servicio.name}`)).toBeVisible()
		await expect(page.locator('.totem-pane [aria-pressed="true"]')).toHaveCount(1)
		await expect(row).toHaveAttribute('aria-pressed', 'true')
		await expect(row.getByText(`Solo ${w.servicio.name}`)).toHaveCSS('color', await row.evaluate((button) => getComputedStyle(button).color))
		await openUnidad(page, w.servicio.name)
		await expect(row).toHaveAttribute('aria-pressed', 'false')
	})

	test('have the size of a finger on a touch screen', async ({ browser, page }) => {
		const phone = await (await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, locale: 'es-CL', storageState: await page.context().storageState() })).newPage()
		await phone.goto('/apps/totem/admin#servicios')

		await expect(rowOf(phone, w.servicio.name, w.box.name)).toBeVisible()
		expect((await rowOf(phone, w.servicio.name, w.box.name).boundingBox()).height).toBeGreaterThanOrEqual(48)
		await rowOf(phone, w.servicio.name, w.box.name).tap()
		await expect(sidebarOf(phone).getByLabel('Nombre de la ventanilla')).toHaveValue(w.box.name)
		await phone.context().close()
	})
})

test.describe('the editor of a configuration section', () => {
	const SECTIONS = { servicios: 'Unidades y ventanillas', pantallas: 'Pantallas', totems: 'Tótems' }
	let w
	let totem

	test.beforeEach(async ({ page }) => {
		await login(page)
		w = await world(page)
		totem = await call(page, 'POST', '/apps/totem/totems', { name: `Tótem ${w.prefix}`, servicioIds: [], printerHost: '', printerPort: 9100 })
	})

	test.afterEach(async ({ page }) => {
		await call(page, 'DELETE', `/apps/totem/totems/${totem.id}`).catch(() => {})
		await w.cleanup()
	})

	const items = (page) => page.locator('.totem-pane').getByRole('article')
	/** The places in the list of the items open in the editor: a ventanilla open in it is no item. */
	const opened = (page) => items(page).evaluateAll((all) => all.flatMap((item, place) => (item.querySelector('[aria-pressed="true"][aria-label^="Editar "]') ? [place] : [])))

	for (const [section, link] of Object.entries(SECTIONS)) {
		test(`${section}: opens by itself at 1181 px and stays closed once closed, until the section changes`, async ({ page }) => {
			await page.setViewportSize({ width: 1181, height: 800 })
			await page.goto(`/apps/totem/admin#${section}`)
			await expect(sidebarOf(page)).toBeVisible()
			expect(await opened(page)).toEqual([0])

			await closeEditor(page)
			await expect(sidebarOf(page)).toHaveCount(0)
			if (section === 'servicios') {
				// The list changes under a closed editor.
				await tileOf(page, w.servicio.name).getByRole('button', { name: `Agregar ventanilla a ${w.servicio.name}` }).click()
				await expect(tileOf(page, w.servicio.name).getByRole('listitem')).toHaveCount(2)
				const added = (await call(page, 'GET', '/apps/totem/boxes')).find((box) => box.servicioIds[0] === w.servicio.id && box.id !== w.box.id)
				await call(page, 'DELETE', `/apps/totem/boxes/${added.id}`)
			}
			await expect(sidebarOf(page)).toHaveCount(0)

			const menu = page.getByRole('navigation', { name: 'Tótem' })
			await menu.getByRole('link', { name: 'Estadísticas' }).click()
			await menu.getByRole('link', { name: link, exact: true }).click()
			await expect(sidebarOf(page)).toBeVisible()
			await expect.poll(() => opened(page)).toEqual([0])
		})

		test(`${section}: stays closed at 1180 px, also when the window grows`, async ({ page }) => {
			await page.setViewportSize({ width: 1180, height: 800 })
			await page.goto(`/apps/totem/admin#${section}`)
			await expect(items(page).first()).toBeVisible()
			expect(await opened(page)).toEqual([])

			await page.setViewportSize({ width: 1400, height: 800 })
			await expect(sidebarOf(page)).toHaveCount(0)
		})
	}

	const NAME = 'Toma de Muestras de Niños'
	const editButton = (page, section) => page.locator('.totem-pane').getByRole('button', {
		name: { servicios: `Editar unidad ${w.servicio.name}`, pantallas: w.screen.name, totems: totem.name }[section],
	})

	/** Press «Editar» where no editor opens by itself, and hold the slide of the one it opens. */
	async function openHeld(page, section) {
		const endSlide = await holdSlide(page)
		await page.setViewportSize({ width: 1180, height: 800 })
		await page.goto(`/apps/totem/admin#${section}`)
		await editButton(page, section).click()
		return endSlide
	}

	for (const section of Object.keys(SECTIONS)) {
		test(`${section}: what a person types while the editor slides in, and right after, all stays in the field`, async ({ page }) => {
			const endSlide = await openHeld(page, section)
			await nameField(page).selectText()
			await page.keyboard.type('Toma de ')
			await endSlide()
			await page.keyboard.type('Muestras de Niños')

			await expect(nameField(page)).toHaveValue(NAME)
			await expect(nameField(page)).toBeFocused()
		})
	}

	test('a name inserted over the selected one as the editor ends its slide is not cut', async ({ page }) => {
		const endSlide = await openHeld(page, 'servicios')
		await nameField(page).selectText()
		await endSlide()
		await page.keyboard.insertText(NAME)

		await expect(nameField(page)).toHaveValue(NAME)
	})

	test('its title takes the focus when it has slid in and nobody is in a field', async ({ page }) => {
		const endSlide = await openHeld(page, 'servicios')
		await endSlide()

		await expect(sidebarOf(page).getByRole('heading', { name: w.servicio.name })).toBeFocused()
	})

	test('the one that opens by itself leaves the focus in the field a person moved to', async ({ page }) => {
		const endSlide = await holdSlide(page)
		await page.setViewportSize({ width: 1181, height: 800 })
		await page.goto('/apps/totem/admin#servicios')
		await nameField(page).focus()
		await sidebarOf(page).getByLabel('Prefijo').focus()
		await endSlide()

		await expect(sidebarOf(page).getByLabel('Prefijo')).toBeFocused()
	})
})
