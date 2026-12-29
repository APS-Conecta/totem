// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Saving a unidad, a ventanilla, a pantalla or a tótem says that it is working, cannot be sent twice, puts the
// answer in the list without reading it again, and keeps what was typed when it fails. A save, a deletion or a test print
// that fails says so in its form, or in a notice once that form is off the screen.

const { test, expect } = require('@playwright/test')
const { call, closeEditor, login, menu, nameField, only, pressDelete, rowOf, sidebarOf, world } = require('./helpers')

let w

const createTotem = (page, name, servicio) => call(page, 'POST', '/apps/totem/totems', { name, servicioIds: [servicio.id], printerHost: '192.168.1.50', printerPort: 9100 })

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
	w.totem = await createTotem(page, `Tótem ${w.prefix}`, w.servicio)
})

test.afterEach(async ({ page }) => {
	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await call(page, 'DELETE', `/apps/totem/totems/${w.totem.id}`).catch(() => {})
	await w.cleanup()
})

const addressOf = (section) => new RegExp(`/apps/totem/${section}(/\\d+)?$`)
const ventanillaField = (page) => sidebarOf(page).getByLabel('Nombre de la ventanilla')
/** Found by its place in the form: a busy button's accessible name may start with its spinner's. */
const saveButton = (page) => sidebarOf(page).locator('button[type="submit"]')
/** Every unidad, pantalla and tótem is a tile. */
const itemOf = (page, name) => page.getByRole('article', { name, exact: true })
/** Nextcloud's own notice, whose close button is part of its text. */
const expectNotice = (page, sentence) => expect(page.locator('.toastify')).toHaveText(`${sentence}✖`)
const ventanillasOf = (page, unidad) => itemOf(page, unidad).getByRole('listitem')
const ventanillaOf = (page, name) => ventanillasOf(page, w.servicio.name).filter({ hasText: name })
const pick = (page, name) => itemOf(page, name).getByRole('button', { name: /^Editar / }).click()

// How each record of `of`, a world with its tótem, is opened.
const openVentanilla = (page, of) => rowOf(page, of.servicio.name, of.box.name).click()
const openServicio = (page, of) => pick(page, of.servicio.name)
const openPantalla = (page, of) => pick(page, of.screen.name)
const openTotem = (page, of) => pick(page, of.totem.name)

// `button` is what saves the form, and `late` how a notice names the record once its form is out of sight.
const FORMS = [
	{ what: 'ventanilla', section: 'boxes', open: openVentanilla, late: () => `«${w.box.name}» de «${w.servicio.name}»`, button: 'Guardar ventanilla', field: ventanillaField, listed: ventanillaOf },
	{ what: 'unidad', section: 'servicios', open: openServicio, late: () => `«${w.servicio.name}»`, button: 'Guardar unidad', field: nameField, listed: itemOf },
	{ what: 'pantalla', section: 'pantallas', open: openPantalla, late: () => `«${w.screen.name}»`, button: 'Guardar pantalla', field: nameField, listed: itemOf },
	{ what: 'tótem', section: 'totems', open: openTotem, late: () => `«${w.totem.name}»`, button: 'Guardar tótem', field: nameField, listed: itemOf },
]

const TAKEN = 'Ese nombre ya está en uso.'
const refuseWith = (message) => (route) => route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ message }) })
const refuse = refuseWith(TAKEN)
const disconnect = (route) => route.abort()
const answerGone = (route) => route.fulfill({ status: 404 })

const HOLDS_TURNO = 'Esta ventanilla tiene un turno en curso.'
const NO_ANSWER = 'No se pudo imprimir: la impresora no respondió. Revisa que esté encendida y conectada a la red.'

// What a form does besides saving: `path` is where `ask` sends it, `undone` how a notice starts once the form is off the
// screen. Each failure is an answer, the form's sentence for it, and what the notice adds to its start. A 404 comes last:
// it takes the ventanilla out of the lists.
const ACTIONS = [
	{
		what: 'the deletion of a ventanilla',
		section: 'servicios',
		path: 'boxes',
		open: openVentanilla,
		field: ventanillaField,
		ask: (page) => pressDelete(page, 'Eliminar ventanilla'),
		undone: () => `No se pudo eliminar «${w.box.name}» de «${w.servicio.name}».`,
		failures: [
			[refuseWith(HOLDS_TURNO), HOLDS_TURNO, ` ${HOLDS_TURNO}`],
			[disconnect, 'No se pudo eliminar la ventanilla.', ''],
			[answerGone, 'Esta ventanilla ya no existe.', ' Esta ventanilla ya no existe.'],
		],
	},
	{
		what: 'the deletion of a pantalla',
		section: 'pantallas',
		path: 'pantallas',
		open: openPantalla,
		ask: (page) => pressDelete(page, 'Eliminar pantalla'),
		undone: () => `No se pudo eliminar «${w.screen.name}».`,
		failures: [
			[disconnect, 'No se pudo eliminar la pantalla.', ''],
			[answerGone, 'Esta pantalla ya no existe.', ' Esta pantalla ya no existe.'],
		],
	},
	{
		what: 'the deletion of a tótem',
		section: 'totems',
		path: 'totems',
		open: openTotem,
		ask: (page) => pressDelete(page, 'Eliminar tótem'),
		undone: () => `No se pudo eliminar «${w.totem.name}».`,
		failures: [
			[disconnect, 'No se pudo eliminar el tótem.', ''],
			[answerGone, 'Este tótem ya no existe.', ' Este tótem ya no existe.'],
		],
	},
	{
		what: 'the test print of a tótem',
		section: 'totems',
		path: 'totems/\\d+/test-print',
		open: openTotem,
		ask: (page) => sidebarOf(page).getByRole('button', { name: 'Probar impresión' }).click(),
		undone: () => `No se pudo probar la impresión de «${w.totem.name}».`,
		failures: [
			[(route) => route.fulfill({ json: { printed: false, totem: w.totem } }), NO_ANSWER, ` ${NO_ANSWER}`],
			[disconnect, 'No se pudo probar la impresión.', ''],
			[answerGone, 'Este tótem ya no existe.', ' Este tótem ya no existe.'],
		],
	},
]

/**
 * Every save, deletion or test print the section sends from now on waits for `release()`, then `answer` settles it (the
 * server, unless given); `sent` and `reads` list those requests and the list reads.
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

/** Opens the record of one of ACTIONS and asks for it, held as in `holdSaves`. */
async function askHeld(page, { path, open, ask }, answer) {
	await open(page, w)
	const held = await holdSaves(page, path, answer)
	await ask(page)
	await expect.poll(() => held.sent).toHaveLength(1)
	return held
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

for (const { what, section, open, button, field, listed } of FORMS) {
	test(`saving a ${what} shows a spinner, is sent once and updates its place in the list with no second read of the list`, async ({ page }) => {
		await page.goto(`/apps/totem/admin#${section}`)
		await open(page, w)
		const name = `Nuevo ${w.prefix}`
		await field(page).fill(name)
		const saves = await holdSaves(page, section)

		expect(await pressTwice(saveButton(page))).toBeLessThan(100)

		await expect(saveButton(page)).toBeDisabled()
		await expect(saveButton(page)).toHaveText(button)
		await expect(sidebarOf(page).getByRole('status').filter({ hasText: 'Se está guardando.' })).toHaveCount(1)
		await field(page).press('Enter')

		saves.release()
		await expect(sidebarOf(page).getByRole('status').filter({ hasText: 'Guardado.' })).toBeVisible()
		await expect(listed(page, name)).toBeVisible()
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
		await open(page, w)
		const name = `Nuevo ${w.prefix}`
		await field(page).fill(name)

		const failures = [
			[refuse, TAKEN],
			[disconnect, /^No se pudo guardar/],
		]
		for (const [fail, sentence] of failures) {
			await page.route(addressOf(section), fail, { times: 1 })
			await pressTwice(saveButton(page))

			await expect(sidebarOf(page).getByRole('alert')).toHaveText(sentence)
			await expect(saveButton(page)).toBeEnabled()
			await expect(page.locator('.toastify')).toHaveCount(0)
			await expect(field(page)).toHaveValue(name)
			await expect(sidebarOf(page).getByText('Guardado.')).toHaveCount(0)
		}

		await saveButton(page).click()
		await expect(listed(page, name)).toBeVisible()
	})
}

for (const action of ACTIONS) {
	const { what, section, undone, failures } = action

	test(`${what} that fails with its editor open says so in the form and shows no notice`, async ({ page }) => {
		await page.goto(`/apps/totem/admin#${section}`)
		for (const [answer, sentence] of failures) {
			const held = await askHeld(page, action, answer)
			held.release()

			await expect(sidebarOf(page).getByRole('alert')).toHaveText(sentence)
			await expect(page.locator('.toastify')).toHaveCount(0)
		}
	})

	test(`${what} that fails after its editor was closed shows a notice that names it`, async ({ page }) => {
		await page.goto(`/apps/totem/admin#${section}`)
		for (const [answer, , reason] of failures) {
			const held = await askHeld(page, action, answer)
			await closeEditor(page)
			await expect(sidebarOf(page)).toHaveCount(0)
			held.release()

			await expectNotice(page, `${undone()}${reason}`)
			await expect(sidebarOf(page)).toHaveCount(0)
			await page.locator('.toastify .toast-close').click()
			await expect(page.locator('.toastify')).toHaveCount(0)
		}
	})

	test(`${what} that fails after its section was left shows a notice that names it`, async ({ page }) => {
		const [answer, , reason] = failures[0]
		await page.goto(`/apps/totem/admin#${section}`)
		const held = await askHeld(page, action, answer)

		await menu(page).getByRole('link', { name: 'Atender' }).click()
		await expect(sidebarOf(page)).toHaveCount(0)
		held.release()

		await expectNotice(page, `${undone()}${reason}`)
	})
}

test('a new ventanilla joins the list from the answer', async ({ page }) => {
	await page.goto('/apps/totem/admin#boxes')
	const { name, id } = w.servicio
	await expect(ventanillasOf(page, name)).toHaveText(only(name, w.box.name))
	const saves = await holdSaves(page, 'boxes')
	saves.release()
	const answer = page.waitForResponse((response) => addressOf('boxes').test(response.url()) && response.request().method() === 'POST')

	await itemOf(page, name).getByRole('button', { name: `Agregar ventanilla a ${name}` }).click()
	const created = await (await answer).json()

	try {
		await expect(ventanillasOf(page, name)).toHaveText(only(name, 'Ventanilla 1', w.box.name))
		expect(saves.sent).toEqual([{ name: 'Ventanilla 1', servicioIds: [id] }])
		expect(saves.reads).toEqual([])
	} finally {
		await call(page, 'DELETE', `/apps/totem/boxes/${created.id}`)
	}
})

test('a ventanilla and a unidad with the same number do not share what a save says', async ({ page }) => {
	const { id, name } = w.servicio
	await page.route(addressOf('boxes'), (route) => route.fulfill({ json: [{ ...w.box, id }] }))
	await page.goto('/apps/totem/admin#servicios')
	await openVentanilla(page, w)
	await ventanillaField(page).fill('Preferente')
	const saves = await holdSaves(page, 'boxes', (route) => route.fulfill({ json: { id, name: 'Preferente', servicioIds: [id] } }))
	await saveButton(page).click()

	await openServicio(page, w)
	await expect(saveButton(page)).toBeEnabled()
	await nameField(page).fill('A medio editar')
	saves.release()

	await expect(ventanillasOf(page, name)).toHaveText(only(name, 'Preferente'))
	await expect(nameField(page)).toHaveValue('A medio editar')
	await expect(sidebarOf(page).getByText('Guardado.')).toHaveCount(0)
})

test.describe('with another record to open', () => {
	let other

	test.beforeEach(async ({ page }) => {
		other = await world(page)
		other.totem = await createTotem(page, `Otro ${other.prefix}`, other.servicio)
	})

	test.afterEach(async ({ page }) => {
		await page.unrouteAll({ behavior: 'ignoreErrors' })
		await call(page, 'DELETE', `/apps/totem/totems/${other.totem.id}`).catch(() => {})
		await other.cleanup()
	})

	/** Renames a record of the world (its ventanilla, unless given) in its form and sends it, held as in `holdSaves`. */
	async function sendRenamed(page, name, answer, { section, open, field } = FORMS[0]) {
		await page.goto(`/apps/totem/admin#${section}`)
		await open(page, w)
		await field(page).fill(name)
		const saves = await holdSaves(page, section, answer)
		await pressTwice(saveButton(page))
		return saves
	}

	test('an answer that arrives after another ventanilla was opened updates the list and leaves the open form alone', async ({ page }) => {
		const name = `Nuevo ${w.prefix}`
		const saves = await sendRenamed(page, name)

		await openVentanilla(page, other)
		await expect(saveButton(page)).toBeEnabled()
		await openVentanilla(page, w)
		await expect(saveButton(page)).toBeDisabled()
		await openVentanilla(page, other)
		await ventanillaField(page).fill('A medio editar')
		saves.release()

		await expect(ventanillasOf(page, w.servicio.name)).toHaveText(only(w.servicio.name, name))
		await expect(ventanillaField(page)).toHaveValue('A medio editar')
		await expect(sidebarOf(page).getByText('Guardado.')).toHaveCount(0)
		expect(saves.sent).toHaveLength(1)
	})

	test('a refusal that arrives after another ventanilla was opened leaves the open form alone', async ({ page }) => {
		const saves = await sendRenamed(page, `Nuevo ${w.prefix}`, (route) => route.fulfill({ status: 404 }))

		await openVentanilla(page, other)
		await ventanillaField(page).fill('A medio editar')
		// After a 404 the form sets its sentence, then reads the list: that read says the refusal is settled.
		const settled = page.waitForResponse((response) => addressOf('boxes').test(response.url()) && response.request().method() === 'GET')
		saves.release()
		await settled

		await expectNotice(page, `No se pudo guardar «${w.box.name}» de «${w.servicio.name}». Esta ventanilla ya no existe.`)
		await expect(sidebarOf(page).getByRole('alert')).toHaveCount(0)
		await expect(ventanillaField(page)).toHaveValue('A medio editar')
		await openVentanilla(page, w)
		await expect(ventanillaField(page)).toHaveValue(w.box.name)
		await expect(saveButton(page)).toBeEnabled()
	})

	for (const form of FORMS) {
		const { what, open, late, field } = form
		for (const [failure, answer, reason] of [['refusal', refuse, ` ${TAKEN}`], ['lost connection', disconnect, '']]) {
			test(`a ${failure} of a ${what} that arrives after another record was opened shows a notice that names it`, async ({ page }) => {
				const saves = await sendRenamed(page, `Nuevo ${w.prefix}`, answer, form)

				await open(page, other)
				await field(page).fill('A medio editar')
				saves.release()

				await expectNotice(page, `No se pudo guardar ${late()}.${reason}`)
				await expect(sidebarOf(page).getByRole('alert')).toHaveCount(0)
				await expect(field(page)).toHaveValue('A medio editar')
			})

			test(`a ${failure} of a ${what} that arrives after its editor was closed shows a notice that names it`, async ({ page }) => {
				const saves = await sendRenamed(page, `Nuevo ${w.prefix}`, answer, form)

				await closeEditor(page)
				await expect(sidebarOf(page)).toHaveCount(0)
				saves.release()

				await expectNotice(page, `No se pudo guardar ${late()}.${reason}`)
				await expect(sidebarOf(page)).toHaveCount(0)
			})
		}

		test(`a refusal of a ${what} that arrives after its section was left shows a notice that names it`, async ({ page }) => {
			const saves = await sendRenamed(page, `Nuevo ${w.prefix}`, refuse, form)

			await menu(page).getByRole('link', { name: 'Atender' }).click()
			await expect(sidebarOf(page)).toHaveCount(0)
			saves.release()

			await expectNotice(page, `No se pudo guardar ${late()}. ${TAKEN}`)
		})
	}

	for (const action of ACTIONS) {
		const { what, section, open, field = nameField, undone, failures } = action

		test(`${what} that fails after another record was opened shows a notice that names it`, async ({ page }) => {
			const [answer, , reason] = failures[0]
			await page.goto(`/apps/totem/admin#${section}`)
			const held = await askHeld(page, action, answer)

			await open(page, other)
			await field(page).fill('A medio editar')
			held.release()

			await expectNotice(page, `${undone()}${reason}`)
			await expect(sidebarOf(page).getByRole('alert')).toHaveCount(0)
			await expect(field(page)).toHaveValue('A medio editar')
		})
	}

	test('a refusal that arrives after the editor was closed and opened again on the same record shows in its form', async ({ page }) => {
		const saves = await sendRenamed(page, `Nuevo ${w.prefix}`, refuse)

		await closeEditor(page)
		await expect(sidebarOf(page)).toHaveCount(0)
		await openVentanilla(page, w)
		await expect(saveButton(page)).toBeDisabled()
		saves.release()

		await expect(sidebarOf(page).getByRole('alert')).toHaveText(TAKEN)
		await expect(page.locator('.toastify')).toHaveCount(0)
	})

	test('an answer that arrives after the editor was closed updates the list and shows nothing', async ({ page }) => {
		const name = `Nuevo ${w.prefix}`
		const saves = await sendRenamed(page, name)

		await closeEditor(page)
		saves.release()

		await expect(ventanillasOf(page, w.servicio.name)).toHaveText(only(w.servicio.name, name))
		await expect(sidebarOf(page)).toHaveCount(0)
		await expect(page.locator('.toastify')).toHaveCount(0)
	})

	test('a new tótem refused after another record was opened is named as it was typed', async ({ page }) => {
		await page.goto('/apps/totem/admin#totems')
		await page.getByRole('button', { name: 'Nuevo tótem' }).click()
		await nameField(page).fill(`Nuevo <b>${w.prefix}</b>`)
		const saves = await holdSaves(page, 'totems', refuse)
		await pressTwice(saveButton(page))

		await openTotem(page, other)
		saves.release()

		await expectNotice(page, `No se pudo guardar «Nuevo <b>${w.prefix}</b>». ${TAKEN}`)
		await expect(sidebarOf(page).getByRole('alert')).toHaveCount(0)
	})
})
