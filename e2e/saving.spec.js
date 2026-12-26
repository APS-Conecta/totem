// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Saving a unidad, a ventanilla, a pantalla or a tótem says that it is working, cannot be sent twice, puts the
// answer in the list without reading it again, and keeps what was typed when it fails.

const { test, expect } = require('@playwright/test')
const { call, login, world } = require('./helpers')

let w
let totem

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
	totem = await call(page, 'POST', '/apps/totem/totems', { name: `Tótem ${w.prefix}`, servicioIds: [w.servicio.id], printerHost: '', printerPort: 9100 })
})

test.afterEach(async ({ page }) => {
	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await call(page, 'DELETE', `/apps/totem/totems/${totem.id}`).catch(() => {})
	await w.cleanup()
})

const FORMS = [
	{ what: 'ventanilla', section: 'boxes', record: () => w.box },
	{ what: 'unidad', section: 'servicios', record: () => w.servicio },
	{ what: 'pantalla', section: 'pantallas', record: () => w.screen },
	{ what: 'tótem', section: 'totems', record: () => totem },
]

const addressOf = (section) => new RegExp(`/apps/totem/${section}(/\\d+)?$`)
const sidebarOf = (page) => page.getByRole('complementary')
const nameField = (page) => sidebarOf(page).getByLabel('Nombre')
/** Found by its place in the form: a busy button's accessible name may start with its spinner's. */
const saveButton = (page) => sidebarOf(page).locator('button[type="submit"]')
const rowOf = (page, name) => page.getByRole('rowheader', { name, exact: true })
/** Only these two rows' relative places: other rows may stand around them. */
const expectOrder = (page, first, second) => expect(rowOf(page, first).or(rowOf(page, second))).toHaveText([first, second])
const pick = (page, name) => rowOf(page, name).getByRole('button').click()

/**
 * Every save the section sends from now on waits for `release()`, then `answer` settles it (the server, unless given);
 * `sent` and `reads` list its saves and list reads.
 */
async function holdSaves(page, section, answer = (route) => route.continue()) {
	const sent = []
	const reads = []
	let release
	const released = new Promise((resolve) => {
		release = resolve
	})
	await page.route(addressOf(section), async (route) => {
		if (route.request().method() === 'GET') {
			reads.push(route.request().url())
			await route.continue()
		} else {
			sent.push(route.request().postDataJSON())
			await released
			await answer(route)
		}
	})
	return { sent, reads, release }
}

/** Presses the button twice before the page can redraw; answers the ms until it is disabled with its spinner. */
function pressTwice(button) {
	return button.evaluate((element) => new Promise((resolve, reject) => {
		const pressed = performance.now()
		const giveUp = setTimeout(() => reject(new Error('The button never showed that it is saving')), 5000)
		new MutationObserver((_, observer) => {
			if (element.disabled && element.querySelector('.loading-icon')) {
				clearTimeout(giveUp)
				observer.disconnect()
				resolve(performance.now() - pressed)
			}
		}).observe(element, { attributes: true, childList: true, subtree: true })
		element.click()
		element.click()
	}))
}

/** How far «Guardado.» starts after the button ends, and how much of its height they share: read at once, as the sidebar may still be sliding in. */
function noticeBesideButton(page) {
	return sidebarOf(page).evaluate((sidebar) => {
		const button = sidebar.querySelector('button[type="submit"]').getBoundingClientRect()
		const notice = [...sidebar.querySelectorAll('[role="status"]')].find((status) => status.textContent.trim() === 'Guardado.').getBoundingClientRect()
		return { gap: notice.left - button.right, overlap: Math.min(button.bottom, notice.bottom) - Math.max(button.top, notice.top) }
	})
}

for (const { what, section, record } of FORMS) {
	test(`saving a ${what} shows a spinner, is sent once and updates its row with no second read of the list`, async ({ page }) => {
		await page.goto(`/apps/totem/admin#${section}`)
		await pick(page, record().name)
		const name = `Nuevo ${w.prefix}`
		await nameField(page).fill(name)
		const saves = await holdSaves(page, section)

		expect(await pressTwice(saveButton(page))).toBeLessThan(100)

		await expect(saveButton(page)).toBeDisabled()
		await expect(saveButton(page)).toHaveText(`Guardar ${what}`)
		await expect(sidebarOf(page).getByRole('status').filter({ hasText: 'Se está guardando.' })).toHaveCount(1)
		await nameField(page).press('Enter')

		saves.release()
		await expect(sidebarOf(page).getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
		await expect(rowOf(page, name)).toBeVisible()
		await expect(saveButton(page)).toBeEnabled()
		await expect(saveButton(page).locator('.loading-icon')).toHaveCount(0)
		expect(saves.sent.map((body) => body.name)).toEqual([name])
		expect(saves.reads).toEqual([])

		const { gap, overlap } = await noticeBesideButton(page)
		expect(gap).toBeGreaterThanOrEqual(0)
		expect(overlap).toBeGreaterThan(0)
	})

	test(`a ${what} that could not be saved keeps what was typed and can be saved again`, async ({ page }) => {
		await page.goto(`/apps/totem/admin#${section}`)
		await pick(page, record().name)
		const name = `Nuevo ${w.prefix}`
		await nameField(page).fill(name)

		const failures = [
			[(route) => route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ message: 'Ese nombre ya está en uso.' }) }), 'Ese nombre ya está en uso.'],
			[(route) => route.abort(), /^No se pudo guardar/],
		]
		for (const [fail, sentence] of failures) {
			await page.route(addressOf(section), fail, { times: 1 })
			await pressTwice(saveButton(page))

			await expect(sidebarOf(page).getByRole('alert')).toHaveText(sentence)
			await expect(saveButton(page)).toBeEnabled()
			await expect(nameField(page)).toHaveValue(name)
			await expect(sidebarOf(page).getByText('Guardado.')).toHaveCount(0)
		}

		await saveButton(page).click()
		await expect(rowOf(page, name)).toBeVisible()
	})
}

test('a new ventanilla joins the list from the answer', async ({ page }) => {
	await page.goto('/apps/totem/admin#boxes')
	await expect(rowOf(page, w.box.name)).toBeVisible()
	const name = `Otra ${w.prefix}`
	await page.getByRole('button', { name: 'Nueva ventanilla' }).click()
	await nameField(page).fill(name)
	await sidebarOf(page).getByText(w.servicio.name, { exact: true }).click()
	const saves = await holdSaves(page, 'boxes')
	saves.release()
	const answer = page.waitForResponse((response) => addressOf('boxes').test(response.url()) && response.request().method() === 'POST')

	await saveButton(page).click()
	const created = await (await answer).json()

	try {
		await expect(rowOf(page, name)).toBeVisible()
		await expect(page.getByRole('row').filter({ has: rowOf(page, name) })).toContainText(w.servicio.name)
		await expectOrder(page, name, w.box.name)
		expect(saves.reads).toEqual([])
	} finally {
		await call(page, 'DELETE', `/apps/totem/boxes/${created.id}`)
	}
})

test('a saved ventanilla stays before another unidad\'s of the same name with a higher id', async ({ page }) => {
	const twin = await world(page, { boxName: w.box.name })
	const rows = page.getByRole('row').filter({ has: rowOf(page, w.box.name) })
	const unidades = [w.servicio.name, twin.servicio.name]

	try {
		await page.goto('/apps/totem/admin#boxes')
		await expect(rows).toContainText(unidades)
		await rows.filter({ hasText: w.servicio.name }).getByRole('button').click()
		const saves = await holdSaves(page, 'boxes')
		saves.release()

		await saveButton(page).click()

		await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
		await expect(rows).toContainText(unidades)
		expect(saves.reads).toEqual([])
	} finally {
		await twin.cleanup()
	}
})

test.describe('with another ventanilla to open', () => {
	let other

	test.beforeEach(async ({ page }) => {
		other = await call(page, 'POST', '/apps/totem/boxes', { name: `Otra ${w.prefix}`, servicioIds: [w.servicio.id] })
	})

	test.afterEach(async ({ page }) => {
		await page.unrouteAll({ behavior: 'ignoreErrors' })
		await call(page, 'DELETE', `/apps/totem/boxes/${other.id}`)
	})

	/** Renames the world's ventanilla in the form and sends it, held as in `holdSaves`. */
	async function sendRenamed(page, name, answer) {
		await page.goto('/apps/totem/admin#boxes')
		await pick(page, w.box.name)
		await nameField(page).fill(name)
		const saves = await holdSaves(page, 'boxes', answer)
		await pressTwice(saveButton(page))
		return saves
	}

	test('an answer that arrives after another ventanilla was opened updates the list and leaves the open form alone', async ({ page }) => {
		const name = `Nuevo ${w.prefix}`
		const saves = await sendRenamed(page, name)

		await pick(page, other.name)
		await expect(saveButton(page)).toBeEnabled()
		await pick(page, w.box.name)
		await expect(saveButton(page)).toBeDisabled()
		await pick(page, other.name)
		await nameField(page).fill('A medio editar')
		saves.release()

		await expect(rowOf(page, name)).toBeVisible()
		await expectOrder(page, name, other.name)
		await expect(nameField(page)).toHaveValue('A medio editar')
		await expect(sidebarOf(page).getByText('Guardado.')).toHaveCount(0)
		expect(saves.sent).toHaveLength(1)
	})

	test('a refusal that arrives after another ventanilla was opened leaves the open form alone', async ({ page }) => {
		const saves = await sendRenamed(page, `Nuevo ${w.prefix}`, (route) => route.fulfill({ status: 404 }))

		await pick(page, other.name)
		await nameField(page).fill('A medio editar')
		// After a 404 the form sets its sentence, then reads the list: that read says the refusal is settled.
		const settled = page.waitForResponse((response) => addressOf('boxes').test(response.url()) && response.request().method() === 'GET')
		saves.release()
		await settled

		await expect(sidebarOf(page).getByRole('alert')).toHaveCount(0)
		await expect(nameField(page)).toHaveValue('A medio editar')
		await pick(page, w.box.name)
		await expect(nameField(page)).toHaveValue(w.box.name)
		await expect(saveButton(page)).toBeEnabled()
	})
})
