// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Saving a unidad, a ventanilla, a pantalla or a tótem says that it is working, cannot be sent twice, puts the
// answer in the list without reading it again, and keeps what was typed when it fails. A save, a deletion or a test print
// that fails says so in its form, or in a notice once that form is off the screen.

const { test, expect } = require('@playwright/test')
const { call, closeEditor, login, menu, nameField, sidebarOf, world } = require('./helpers')

let w
let totem

const createTotem = (page, name, servicio) => call(page, 'POST', '/apps/totem/totems', { name, servicioIds: [servicio.id], printerHost: '192.168.1.50', printerPort: 9100 })

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
	totem = await createTotem(page, `Tótem ${w.prefix}`, w.servicio)
})

test.afterEach(async ({ page }) => {
	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await call(page, 'DELETE', `/apps/totem/totems/${totem.id}`).catch(() => {})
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
const pick = (page, name) => itemOf(page, name).locator('[aria-pressed]').click()

// A ventanilla is edited in the form of its unidad: `opened` is the record picked in the list, `button` what saves it.
// `late` is how a notice names it once its form is out of sight.
const FORMS = [
	{ what: 'ventanilla', section: 'boxes', opened: () => w.servicio, late: () => `«${w.box.name}» de «${w.servicio.name}»`, button: 'Guardar unidad', field: ventanillaField, listed: ventanillaOf },
	{ what: 'unidad', section: 'servicios', opened: () => w.servicio, late: () => `«${w.servicio.name}»`, button: 'Guardar unidad', field: nameField, listed: itemOf },
	{ what: 'pantalla', section: 'pantallas', opened: () => w.screen, late: () => `«${w.screen.name}»`, button: 'Guardar pantalla', field: nameField, listed: itemOf },
	{ what: 'tótem', section: 'totems', opened: () => totem, late: () => `«${totem.name}»`, button: 'Guardar tótem', field: nameField, listed: itemOf },
]

const TAKEN = 'Ese nombre ya está en uso.'
const refuseWith = (message) => (route) => route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ message }) })
const refuse = refuseWith(TAKEN)
const disconnect = (route) => route.abort()
const answerGone = (route) => route.fulfill({ status: 404 })

function pressDelete(label) {
	return async (page) => {
		await sidebarOf(page).getByRole('button', { name: label }).click()
		await sidebarOf(page).getByRole('button', { name: 'Sí, eliminar' }).click()
	}
}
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
		opened: () => w.servicio,
		ask: pressDelete('Eliminar ventanilla'),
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
		opened: () => w.screen,
		ask: pressDelete('Eliminar pantalla'),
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
		opened: () => totem,
		ask: pressDelete('Eliminar tótem'),
		undone: () => `No se pudo eliminar «${totem.name}».`,
		failures: [
			[disconnect, 'No se pudo eliminar el tótem.', ''],
			[answerGone, 'Este tótem ya no existe.', ' Este tótem ya no existe.'],
		],
	},
	{
		what: 'the test print of a tótem',
		section: 'totems',
		path: 'totems/\\d+/test-print',
		opened: () => totem,
		ask: (page) => sidebarOf(page).getByRole('button', { name: 'Probar impresión' }).click(),
		undone: () => `No se pudo probar la impresión de «${totem.name}».`,
		failures: [
			[(route) => route.fulfill({ json: { printed: false, totem } }), NO_ANSWER, ` ${NO_ANSWER}`],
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
async function askHeld(page, { path, opened, ask }, answer) {
	await pick(page, opened().name)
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

for (const { what, section, opened, button, field, listed } of FORMS) {
	test(`saving a ${what} shows a spinner, is sent once and updates its place in the list with no second read of the list`, async ({ page }) => {
		await page.goto(`/apps/totem/admin#${section}`)
		await pick(page, opened().name)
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
		await pick(page, opened().name)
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
	await expect(ventanillasOf(page, w.servicio.name)).toHaveText([w.box.name])
	await pick(page, w.servicio.name)
	await sidebarOf(page).getByRole('button', { name: 'Agregar ventanilla' }).click()
	const name = `Otra ${w.prefix}`
	await sidebarOf(page).getByRole('group', { name: 'Ventanilla 1', exact: true }).getByLabel('Nombre de la ventanilla').fill(name)
	const saves = await holdSaves(page, 'boxes')
	saves.release()
	const answer = page.waitForResponse((response) => addressOf('boxes').test(response.url()) && response.request().method() === 'POST')

	await saveButton(page).click()
	const created = await (await answer).json()

	try {
		await expect(ventanillasOf(page, w.servicio.name)).toHaveText([name, w.box.name])
		expect(saves.sent).toEqual([{ name, servicioIds: [w.servicio.id] }])
		expect(saves.reads).toEqual([])
	} finally {
		await call(page, 'DELETE', `/apps/totem/boxes/${created.id}`)
	}
})

test('a ventanilla deleted while its unidad is being saved is not created', async ({ page }) => {
	await page.goto('/apps/totem/admin#servicios')
	await pick(page, w.servicio.name)
	await sidebarOf(page).getByRole('button', { name: 'Agregar ventanilla' }).click()
	const proposed = sidebarOf(page).getByRole('group', { name: 'Ventanilla 1', exact: true })
	const unidad = await holdSaves(page, 'servicios')
	const boxes = await holdSaves(page, 'boxes')
	boxes.release()

	try {
		await saveButton(page).click()
		await expect.poll(() => unidad.sent).toHaveLength(1)
		await proposed.getByRole('button', { name: 'Eliminar ventanilla' }).click()
		await proposed.getByRole('button', { name: 'Sí, eliminar' }).click()
		await expect(proposed).toHaveCount(0)
		unidad.release()

		await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
		expect(boxes.sent).toEqual([])
		await expect(ventanillasOf(page, w.servicio.name)).toHaveText([w.box.name])
	} finally {
		const left = (await call(page, 'GET', '/apps/totem/boxes')).filter((box) => box.servicioIds[0] === w.servicio.id && box.id !== w.box.id)
		for (const box of left) {
			await call(page, 'DELETE', `/apps/totem/boxes/${box.id}`)
		}
	}
})

test.describe('with another record to open', () => {
	let other
	let otherTotem

	test.beforeEach(async ({ page }) => {
		other = await world(page)
		otherTotem = await createTotem(page, `Otro ${other.prefix}`, other.servicio)
	})

	test.afterEach(async ({ page }) => {
		await page.unrouteAll({ behavior: 'ignoreErrors' })
		await call(page, 'DELETE', `/apps/totem/totems/${otherTotem.id}`).catch(() => {})
		await other.cleanup()
	})

	/** Renames a record of the world (its ventanilla, unless given) in its form and sends it, held as in `holdSaves`. */
	async function sendRenamed(page, name, answer, { section, opened, field } = FORMS[0]) {
		await page.goto(`/apps/totem/admin#${section}`)
		await pick(page, opened().name)
		await field(page).fill(name)
		const saves = await holdSaves(page, section, answer)
		await pressTwice(saveButton(page))
		return saves
	}

	test('an answer that arrives after another unidad was opened updates the list and leaves the open form alone', async ({ page }) => {
		const name = `Nuevo ${w.prefix}`
		const saves = await sendRenamed(page, name)

		await pick(page, other.servicio.name)
		await expect(saveButton(page)).toBeEnabled()
		await pick(page, w.servicio.name)
		await expect(saveButton(page)).toBeDisabled()
		await pick(page, other.servicio.name)
		await nameField(page).fill('A medio editar')
		saves.release()

		await expect(ventanillasOf(page, w.servicio.name)).toHaveText([name])
		await expect(nameField(page)).toHaveValue('A medio editar')
		await expect(sidebarOf(page).getByText('Guardado.')).toHaveCount(0)
		expect(saves.sent).toHaveLength(1)
	})

	test('a refusal that arrives after another unidad was opened leaves the open form alone', async ({ page }) => {
		const saves = await sendRenamed(page, `Nuevo ${w.prefix}`, (route) => route.fulfill({ status: 404 }))

		await pick(page, other.servicio.name)
		await nameField(page).fill('A medio editar')
		// After a 404 the form sets its sentence, then reads the list: that read says the refusal is settled.
		const settled = page.waitForResponse((response) => addressOf('boxes').test(response.url()) && response.request().method() === 'GET')
		saves.release()
		await settled

		await expectNotice(page, `No se pudo guardar «${w.box.name}» de «${w.servicio.name}». ${w.box.name} ya no existe.`)
		await expect(sidebarOf(page).getByRole('alert')).toHaveCount(0)
		await expect(nameField(page)).toHaveValue('A medio editar')
		await pick(page, w.servicio.name)
		await expect(ventanillaField(page)).toHaveValue(w.box.name)
		await expect(saveButton(page)).toBeEnabled()
	})

	const another = { boxes: () => other.servicio, servicios: () => other.servicio, pantallas: () => other.screen, totems: () => otherTotem }
	for (const form of FORMS) {
		const { what, section, late } = form
		for (const [failure, answer, reason] of [['refusal', refuse, ` ${TAKEN}`], ['lost connection', disconnect, '']]) {
			test(`a ${failure} of a ${what} that arrives after another record was opened shows a notice that names it`, async ({ page }) => {
				const saves = await sendRenamed(page, `Nuevo ${w.prefix}`, answer, form)

				await pick(page, another[section]().name)
				await nameField(page).fill('A medio editar')
				saves.release()

				await expectNotice(page, `No se pudo guardar ${late()}.${reason}`)
				await expect(sidebarOf(page).getByRole('alert')).toHaveCount(0)
				await expect(nameField(page)).toHaveValue('A medio editar')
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
		const { what, section, undone, failures } = action

		test(`${what} that fails after another record was opened shows a notice that names it`, async ({ page }) => {
			const [answer, , reason] = failures[0]
			await page.goto(`/apps/totem/admin#${section}`)
			const held = await askHeld(page, action, answer)

			await pick(page, another[section]().name)
			await nameField(page).fill('A medio editar')
			held.release()

			await expectNotice(page, `${undone()}${reason}`)
			await expect(sidebarOf(page).getByRole('alert')).toHaveCount(0)
			await expect(nameField(page)).toHaveValue('A medio editar')
		})
	}

	test('a refusal that arrives after the editor was closed and opened again on the same record shows in its form', async ({ page }) => {
		const saves = await sendRenamed(page, `Nuevo ${w.prefix}`, refuse)

		await closeEditor(page)
		await expect(sidebarOf(page)).toHaveCount(0)
		await pick(page, w.servicio.name)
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

		await expect(ventanillasOf(page, w.servicio.name)).toHaveText([name])
		await expect(sidebarOf(page)).toHaveCount(0)
		await expect(page.locator('.toastify')).toHaveCount(0)
	})

	test('a new tótem refused after another record was opened is named as it was typed', async ({ page }) => {
		await page.goto('/apps/totem/admin#totems')
		await page.getByRole('button', { name: 'Nuevo tótem' }).click()
		await nameField(page).fill(`Nuevo <b>${w.prefix}</b>`)
		const saves = await holdSaves(page, 'totems', refuse)
		await pressTwice(saveButton(page))

		await pick(page, otherTotem.name)
		saves.release()

		await expectNotice(page, `No se pudo guardar «Nuevo <b>${w.prefix}</b>». ${TAKEN}`)
		await expect(sidebarOf(page).getByRole('alert')).toHaveCount(0)
	})
})
