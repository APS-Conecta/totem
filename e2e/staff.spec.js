// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The staff app, end to end: one Nextcloud app with a menu (Operación and Configuración), the section in the
// middle and the sidebar on the right. Names carry the run's id so nothing collides with an earlier run.

const { test, expect } = require('@playwright/test')
const { call, callNew, chooseVentanilla, issue, login, nextPrefix, tileOf, world } = require('./helpers')

const SECTIONS = [
	{ link: 'Atender', path: '/apps/totem/box', title: 'Elige tu ventanilla' },
	{ link: 'Estadísticas', path: '/apps/totem/estadisticas', title: 'Estadísticas' },
	{ link: 'Unidades y ventanillas', path: '/apps/totem/admin#servicios', title: 'Unidades y ventanillas' },
	{ link: 'Pantallas', path: '/apps/totem/admin#pantallas', title: 'Pantallas' },
	{ link: 'Tótems', path: '/apps/totem/admin#totems', title: 'Tótems' },
]
const here = (page) => new URL(page.url()).pathname + new URL(page.url()).hash
const menu = (page) => page.getByRole('navigation', { name: 'Tótem' })

const ACCOUNTS = '/ocs/v2.php/cloud/users'
const AS_ADMIN = { 'OCS-APIRequest': 'true', Authorization: 'Basic ' + Buffer.from('admin:admin').toString('base64') }

/**
 * Runs `use(staff, user)` with a page logged in as an account of its own, not an admin's, and deletes the account.
 *
 * @param root0
 * @param root0.browser
 * @param root0.page
 * @param use
 */
async function asNewUser({ browser, page }, use) {
	const run = Date.now().toString(36)
	const user = `staff-${run}`
	const password = `Totem-${run}-Clinic-2026!`
	const created = await page.request.post(ACCOUNTS, {
		headers: AS_ADMIN,
		form: { userid: user, password },
	})
	expect(created.ok()).toBe(true)
	try {
		const staff = await (await browser.newContext({ locale: 'es-CL' })).newPage()
		await login(staff, user, password)
		await use(staff, user)
		await staff.context().close()
	} finally {
		await page.request.delete(`${ACCOUNTS}/${user}`, { headers: AS_ADMIN, timeout: 120_000 })
	}
}

test.describe('the menu', () => {
	test('reaches every section, keeps the address in step and follows the back button', async ({ page }) => {
		await login(page)
		await page.goto('/apps/totem/box')
		await expect(page.getByRole('heading', { level: 2, name: SECTIONS[0].title, exact: true })).toBeVisible()
		await expect(menu(page).getByRole('link', { name: SECTIONS[0].link, exact: true })).toHaveAttribute('aria-current', 'page')

		// Two labelled groups, the same entries for everyone.
		await expect(menu(page).getByText('Operación', { exact: true })).toBeVisible()
		await expect(menu(page).getByText('Configuración', { exact: true })).toBeVisible()

		for (const section of SECTIONS.slice(1)) {
			await menu(page).getByRole('link', { name: section.link, exact: true }).click()
			await expect(page.getByRole('heading', { level: 2, name: section.title, exact: true }).first()).toBeVisible()
			expect(here(page)).toBe(section.path)
			await expect(menu(page).getByRole('link', { name: section.link, exact: true })).toHaveAttribute('aria-current', 'page')
		}

		// The back button returns to the section visited just before the last one.
		const before = SECTIONS.at(-2)
		await page.goBack()
		await expect(page.getByRole('heading', { level: 2, name: before.title, exact: true }).first()).toBeVisible()
		expect(here(page)).toBe(before.path)
	})

	test('opens the section its old address names', async ({ page }) => {
		await login(page)

		await page.goto('/apps/totem/estadisticas')
		await expect(page.getByRole('heading', { level: 2, name: 'Estadísticas', exact: true }).first()).toBeVisible()

		await page.goto('/apps/totem/admin#pantallas')
		await expect(page.getByRole('heading', { level: 2, name: 'Pantallas', exact: true }).first()).toBeVisible()
	})

	test('opens «Unidades y ventanillas» at the address each of the two sections had, and the back button returns to it', async ({ page }) => {
		await login(page)
		const title = page.getByRole('heading', { level: 2, name: 'Unidades y ventanillas', exact: true }).first()

		for (const address of ['/apps/totem/admin#servicios', '/apps/totem/admin#boxes']) {
			await page.goto('/apps/totem/box')
			await page.goto(address)
			await expect(title).toBeVisible()
			await expect(menu(page).getByRole('link', { name: 'Unidades y ventanillas', exact: true })).toHaveAttribute('aria-current', 'page')

			await menu(page).getByRole('link', { name: 'Pantallas', exact: true }).click()
			await expect(page.getByRole('heading', { level: 2, name: 'Pantallas', exact: true }).first()).toBeVisible()
			await page.goBack()
			await expect(title).toBeVisible()
			expect(here(page)).toBe(address)
		}
	})

	test('opens the totem in a new tab', async ({ page, context }) => {
		await login(page)
		await page.goto('/apps/totem/box')

		const [kiosk] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: 'Abrir tótem' }).click()])

		await expect(kiosk).toHaveURL(/\/apps\/totem\/totem$/)
	})
})

test('Nextcloud calls the app «Tótem», in Spanish and in English', async ({ browser, page }) => {
	// Creating a user's first session and deleting the user afterwards are both slow in Nextcloud.
	test.setTimeout(180_000)
	// A language is an account's: this one is the test's own.
	await asNewUser({ browser, page }, async (staff, user) => {
		for (const language of ['es', 'en']) {
			const set = await page.request.put(`${ACCOUNTS}/${user}`, { headers: AS_ADMIN, form: { key: 'language', value: language } })
			expect(set.ok()).toBe(true)

			await staff.goto('/apps/totem/box')
			await expect(staff.locator('html')).toHaveAttribute('lang', language)
			await expect(staff).toHaveTitle(/^Tótem - /)
			await expect(menu(staff)).toBeVisible()
			await staff.locator('header').getByRole('button', { name: /Tótem$/ }).click()
			await expect(staff.getByRole('menuitem', { name: 'Tótem', exact: true })).toHaveAttribute('href', '/apps/totem/box')
		}
	})
})

test.describe('configuration in the sidebar', () => {
	test('a unidad is created in the sidebar and shows in the list', async ({ page }) => {
		await login(page)
		await page.goto('/apps/totem/admin#servicios')
		const run = Date.now().toString(36).toUpperCase()
		const name = `Unidad ${run}`
		await expect(page.getByRole('heading', { level: 2, name: 'Unidades y ventanillas', exact: true }).first()).toBeVisible()

		await page.getByRole('button', { name: 'Nueva unidad' }).click()
		const sidebar = page.getByRole('complementary')
		await expect(sidebar.getByRole('heading', { name: 'Nueva unidad' })).toBeVisible()
		await sidebar.getByLabel('Nombre').fill(name)
		await sidebar.getByLabel('Prefijo').fill(run.slice(-4))
		await sidebar.getByText('Es un sector').click()
		await sidebar.getByRole('button', { name: 'Guardar unidad' }).click()

		await expect(sidebar.getByText('Guardado.')).toBeVisible()
		await expect(page.getByRole('article', { name, exact: true })).toContainText('Sector')

		const created = await call(page, 'GET', '/apps/totem/servicios')
		const saved = created.find((s) => s.name === name)
		await call(page, 'PUT', `/apps/totem/servicios/${saved.id}`, { ...saved, active: false })
	})

	test('"Abrir pantalla" opens the display in a new tab', async ({ page, context }) => {
		await login(page)
		const w = await world(page)
		try {
			await page.goto('/apps/totem/admin#pantallas')
			const row = page.getByRole('row', { name: new RegExp(w.screen.name) })

			const [display] = await Promise.all([context.waitForEvent('page'), row.getByRole('link', { name: 'Abrir pantalla' }).click()])

			await expect(display).toHaveURL(new RegExp(`/apps/totem/display/${w.screen.slug}$`))
			await expect(display.getByRole('status')).toBeVisible()
		} finally {
			await w.cleanup()
		}
	})

	test('is open to a logged-in user who is not an admin', async ({ browser, page }) => {
		// Creating a user's first session and deleting the user afterwards are both slow in Nextcloud.
		test.setTimeout(180_000)
		await asNewUser({ browser, page }, async (staff) => {
			await staff.goto('/apps/totem/admin#servicios')
			await expect(staff.getByRole('heading', { level: 2, name: 'Unidades y ventanillas', exact: true }).first()).toBeVisible()
			await expect(menu(staff).getByRole('link', { name: 'Pantallas', exact: true })).toBeVisible()
			expect(await call(staff, 'GET', '/apps/totem/servicios')).toBeInstanceOf(Array)
		})
	})
})

test.describe('a unidad and its ventanillas', () => {
	const BOXES = /\/apps\/totem\/boxes$/
	const sidebarOf = (page) => page.getByRole('complementary')
	const openUnidad = (page, name) => tileOf(page, name).getByRole('button', { name: `Editar ${name}` }).click()
	const namesIn = (page) => sidebarOf(page).getByLabel('Nombre de la ventanilla')
	const ventanilla = (page, name) => sidebarOf(page).getByRole('group', { name, exact: true })
	const save = (page) => sidebarOf(page).getByRole('button', { name: 'Guardar unidad' }).click()
	const boxesOf = async (page, servicioId) => (await call(page, 'GET', '/apps/totem/boxes')).filter((box) => box.servicioIds[0] === servicioId)

	/** Opens a new unidad with this name and prefix, and the two ventanillas the editor proposes; saves nothing. */
	async function fillNew(page, name, prefix) {
		await page.getByRole('button', { name: 'Nueva unidad' }).click()
		await sidebarOf(page).getByLabel('Nombre', { exact: true }).fill(name)
		await sidebarOf(page).getByLabel('Prefijo').fill(prefix)
		await sidebarOf(page).getByRole('button', { name: 'Agregar ventanilla' }).click()
		await sidebarOf(page).getByRole('button', { name: 'Agregar ventanilla' }).click()
	}

	/** Removes the ventanillas of the unidad named `name` and switches it off. */
	async function removeUnidad(page, name) {
		const servicio = (await call(page, 'GET', '/apps/totem/servicios')).find((s) => s.name === name)
		if (servicio) {
			for (const box of await boxesOf(page, servicio.id)) {
				await call(page, 'DELETE', `/apps/totem/boxes/${box.id}`)
			}
			await call(page, 'PUT', `/apps/totem/servicios/${servicio.id}`, { ...servicio, active: false })
		}
	}

	test('a new unidad and two ventanillas are made without leaving the section', async ({ page }) => {
		await login(page)
		const prefix = nextPrefix()
		const name = `Unidad ${prefix}`
		await page.goto('/apps/totem/admin#servicios')
		try {
			await fillNew(page, name, prefix)
			await expect(ventanilla(page, 'Ventanilla 1')).toBeVisible()
			await expect(ventanilla(page, 'Ventanilla 2')).toBeVisible()
			await save(page)

			await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
			await expect(tileOf(page, name).getByRole('listitem')).toHaveText(['Ventanilla 1', 'Ventanilla 2'])
			expect(here(page)).toBe('/apps/totem/admin#servicios')

			// «+ Ventanilla» creates the next number at once; the open editor gets it too.
			await tileOf(page, name).getByRole('button', { name: `Agregar ventanilla a ${name}` }).click()
			await expect(tileOf(page, name).getByRole('listitem')).toHaveText(['Ventanilla 1', 'Ventanilla 2', 'Ventanilla 3'])
			await expect(ventanilla(page, 'Ventanilla 3')).toBeVisible()

			// Deleting asks first; the number it leaves is the next one proposed.
			await ventanilla(page, 'Ventanilla 2').getByRole('button', { name: 'Eliminar ventanilla' }).click()
			await expect(ventanilla(page, 'Ventanilla 2').getByText('¿Eliminar Ventanilla 2?')).toBeVisible()
			await expect(tileOf(page, name).getByRole('listitem')).toHaveCount(3)
			await ventanilla(page, 'Ventanilla 2').getByRole('button', { name: 'Sí, eliminar' }).click()
			await expect(sidebarOf(page).getByText('Ventanilla eliminada.')).toBeVisible()
			await expect(tileOf(page, name).getByRole('listitem')).toHaveText(['Ventanilla 1', 'Ventanilla 3'])
			await sidebarOf(page).getByRole('button', { name: 'Agregar ventanilla' }).click()
			await expect(ventanilla(page, 'Ventanilla 2')).toBeVisible()

			await page.reload()
			await expect(tileOf(page, name).getByRole('listitem')).toHaveText(['Ventanilla 1', 'Ventanilla 3'])
		} finally {
			await removeUnidad(page, name)
		}
	})

	test('a ventanilla keeps its own unidad first and says which others it helps', async ({ page }) => {
		await login(page)
		const own = await world(page)
		const helped = await world(page)
		try {
			await page.goto('/apps/totem/admin#boxes')
			await openUnidad(page, own.servicio.name)
			const help = ventanilla(page, own.box.name).getByRole('group', { name: 'También atiende' })
			await expect(help.getByText(own.servicio.name, { exact: true })).toHaveCount(0)
			await help.getByText(helped.servicio.name, { exact: true }).click()
			await save(page)

			await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
			await expect(tileOf(page, own.servicio.name).getByRole('listitem')).toHaveText(new RegExp(`${own.box.name}\\s*También ${helped.servicio.name}`))
			// It is listed under its own unidad only.
			await expect(tileOf(page, helped.servicio.name).getByRole('listitem')).toHaveText([helped.box.name])
			expect((await boxesOf(page, own.servicio.id)).map((box) => box.servicioIds)).toEqual([[own.servicio.id, helped.servicio.id]])
		} finally {
			await own.cleanup()
			await helped.cleanup()
		}
	})

	test('a ventanilla that holds a turno is not deleted', async ({ page }) => {
		await login(page)
		const w = await world(page)
		try {
			await callNew(page, w)
			await page.goto('/apps/totem/admin#servicios')
			await openUnidad(page, w.servicio.name)
			await ventanilla(page, w.box.name).getByRole('button', { name: 'Eliminar ventanilla' }).click()
			await ventanilla(page, w.box.name).getByRole('button', { name: 'Sí, eliminar' }).click()

			await expect(sidebarOf(page).getByRole('alert')).toHaveText('Esta ventanilla tiene un turno en curso.')
			await expect(ventanilla(page, w.box.name)).toBeVisible()
			expect(await boxesOf(page, w.servicio.id)).toHaveLength(1)
		} finally {
			await w.cleanup()
		}
	})

	test('a new unidad whose second ventanilla is refused is saved again without making anything twice', async ({ page }) => {
		await login(page)
		const prefix = nextPrefix()
		const name = `Unidad ${prefix}`
		await page.goto('/apps/totem/admin#servicios')
		try {
			await fillNew(page, name, prefix)
			await ventanilla(page, 'Ventanilla 2').getByLabel('Nombre de la ventanilla').fill('ventanilla 1')
			await save(page)

			await expect(sidebarOf(page).getByRole('alert')).toHaveText('Ya existe una ventanilla con ese nombre.')
			await expect(sidebarOf(page).getByText('Guardado.')).toHaveCount(0)
			await expect(namesIn(page)).toHaveCount(2)
			await ventanilla(page, 'ventanilla 1').getByLabel('Nombre de la ventanilla').fill('Preferente')
			await save(page)

			await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
			await expect(tileOf(page, name).getByRole('listitem')).toHaveText(['Preferente', 'Ventanilla 1'])
			const servicios = (await call(page, 'GET', '/apps/totem/servicios')).filter((s) => s.prefix === prefix)
			expect(servicios).toHaveLength(1)
			expect((await boxesOf(page, servicios[0].id)).map((box) => box.name)).toEqual(['Preferente', 'Ventanilla 1'])
		} finally {
			await removeUnidad(page, name)
		}
	})

	test('«+ Ventanilla» shows that it is working, is sent once, and says why when it fails', async ({ page }) => {
		await login(page)
		const w = await world(page, { boxName: 'Ventanilla 1' })
		const add = tileOf(page, w.servicio.name).getByRole('button', { name: `Agregar ventanilla a ${w.servicio.name}` })
		const isCreate = (route) => route.request().method() === 'POST'
		try {
			await page.goto('/apps/totem/admin#servicios')
			await page.route(BOXES, (route) => (isCreate(route) ? route.abort() : route.continue()))
			await add.click()
			await expect(tileOf(page, w.servicio.name).getByRole('alert')).toHaveText('No se pudo agregar la ventanilla.')
			await expect(add).toBeEnabled()
			await page.unrouteAll()

			let release
			const released = new Promise((resolve) => {
				release = resolve
			})
			const sent = []
			await page.route(BOXES, async (route) => {
				if (isCreate(route)) {
					sent.push(route.request().postDataJSON())
					await released
				}
				await route.continue()
			})
			await add.evaluate((button) => {
				button.click()
				button.click()
			})
			await expect(add).toBeDisabled()
			await expect(add).toHaveText('Ventanilla')
			await expect(add.locator('.loading-icon')).toHaveCount(1)
			release()

			await expect(tileOf(page, w.servicio.name).getByRole('listitem')).toHaveText(['Ventanilla 1', 'Ventanilla 2'])
			await expect(tileOf(page, w.servicio.name).getByRole('alert')).toHaveCount(0)
			await expect(add).toBeEnabled()
			expect(sent).toEqual([{ name: 'Ventanilla 2', servicioIds: [w.servicio.id] }])
		} finally {
			await page.unrouteAll({ behavior: 'ignoreErrors' })
			await removeUnidad(page, w.servicio.name)
			await w.cleanup()
		}
	})

	test('«+ Ventanilla» does not count a ventanilla that was proposed in the editor and never saved', async ({ page }) => {
		await login(page)
		const w = await world(page, { boxName: 'Ventanilla 1' })
		try {
			await page.goto('/apps/totem/admin#servicios')
			await openUnidad(page, w.servicio.name)
			await sidebarOf(page).getByRole('button', { name: 'Agregar ventanilla' }).click()
			await expect(ventanilla(page, 'Ventanilla 2')).toBeVisible()
			await sidebarOf(page).getByRole('button', { name: 'Cerrar barra lateral' }).click()
			await expect(ventanilla(page, 'Ventanilla 2')).toHaveCount(0)

			await tileOf(page, w.servicio.name).getByRole('button', { name: `Agregar ventanilla a ${w.servicio.name}` }).click()

			await expect(tileOf(page, w.servicio.name).getByRole('listitem')).toHaveText(['Ventanilla 1', 'Ventanilla 2'])
		} finally {
			await removeUnidad(page, w.servicio.name)
			await w.cleanup()
		}
	})

	test('«+ Ventanilla» takes the next number after somebody else took the one it asked for', async ({ page }) => {
		await login(page)
		const w = await world(page, { boxName: 'Ventanilla 1' })
		const add = tileOf(page, w.servicio.name).getByRole('button', { name: `Agregar ventanilla a ${w.servicio.name}` })
		try {
			await page.goto('/apps/totem/admin#servicios')
			await expect(add).toBeVisible()
			await call(page, 'POST', '/apps/totem/boxes', { name: 'Ventanilla 2', servicioIds: [w.servicio.id] })

			await add.click()
			await expect(tileOf(page, w.servicio.name).getByRole('alert')).toHaveText('Ya existe una ventanilla con ese nombre.')
			await expect(tileOf(page, w.servicio.name).getByRole('listitem')).toHaveText(['Ventanilla 1', 'Ventanilla 2'])
			await add.click()

			await expect(tileOf(page, w.servicio.name).getByRole('listitem')).toHaveText(['Ventanilla 1', 'Ventanilla 2', 'Ventanilla 3'])
		} finally {
			await removeUnidad(page, w.servicio.name)
			await w.cleanup()
		}
	})
})

test.describe('«Atender»', () => {
	const CONSOLE = /\/apps\/totem\/console\/boxes$/
	// The page asks for the queues every 10 s; an answer and its render come after that.
	const NEXT_ANSWER = { timeout: 15_000 }
	const waitingInMenu = (page) => menu(page).getByRole('listitem').filter({ hasText: 'Atender' })

	let w
	test.beforeEach(async ({ page }) => {
		await login(page)
		w = await world(page)
	})
	test.afterEach(() => w.cleanup())

	test('shows each ventanilla once, under its own unidad, with «Libre» or the turno it holds', async ({ page }) => {
		const helped = await world(page)
		try {
			await call(page, 'PUT', `/apps/totem/boxes/${w.box.id}`, { name: w.box.name, servicioIds: [w.servicio.id, helped.servicio.id] })
			await page.goto('/apps/totem/box')
			await expect(page.getByRole('button', { name: w.box.name })).toHaveCount(1)
			const own = tileOf(page, w.servicio.name).getByRole('button', { name: w.box.name })
			await expect(own).toContainText('Libre')
			await expect(tileOf(page, helped.servicio.name).getByRole('button')).toHaveText([new RegExp(helped.box.name)])

			const label = await callNew(page, w)
			await expect(own).toContainText(`Atiende ${label}`, NEXT_ANSWER)
			await expect(own).not.toContainText('Libre')
		} finally {
			await helped.cleanup()
		}
	})

	test('shows how many wait, the longest wait and the next turnos, and marks the one the server then calls', async ({ page }) => {
		await issue(page, w, false)
		await issue(page, w, true)
		await page.goto('/apps/totem/box')
		const tile = tileOf(page, w.servicio.name)
		await expect(tile.getByRole('definition')).toHaveText(['2', '0 min'])
		// The preferente came second and is called first.
		await expect(tile.getByRole('listitem').filter({ hasText: w.prefix })).toContainText([`${w.prefix}-P-001`, `${w.prefix}-G-001`])
		await expect(tile.getByRole('listitem').filter({ hasText: 'SIGUIENTE' })).toContainText([`${w.prefix}-P-001`])

		await tile.getByRole('button', { name: w.box.name }).click()
		await page.getByRole('button', { name: 'Llamar siguiente' }).click()

		await expect(page.locator('.totem-box__num')).toHaveText(`${w.prefix}-P-001`)
	})

	test('remembers the ventanilla on that computer, and returns to the choice when it is deleted', async ({ page }) => {
		const choice = page.getByRole('heading', { level: 2, name: 'Elige tu ventanilla', exact: true })
		await chooseVentanilla(page, w)
		const working = page.getByRole('heading', { level: 2, name: w.box.name, exact: true })
		await expect(working).toBeVisible()
		await page.reload()
		await expect(working).toBeVisible()

		await call(page, 'DELETE', `/apps/totem/boxes/${w.box.id}`)
		await expect(choice).toBeVisible(NEXT_ANSWER)
		await expect(tileOf(page, w.servicio.name)).toBeVisible()

		await page.reload()
		await expect(choice).toBeVisible()
	})

	test('the number in the menu follows the queue, in every section, without a reload', async ({ page }) => {
		// Other tests issue turnos in this instance meanwhile: the answer keeps this unidad alone.
		await page.route(CONSOLE, async (route) => {
			const response = await route.fetch()
			const body = await response.json()
			await route.fulfill({ response, json: { ...body, servicios: body.servicios.filter((s) => s.id === w.servicio.id) } })
		})
		const answer = page.waitForResponse(CONSOLE)
		await page.goto('/apps/totem/estadisticas')
		await answer
		await expect(waitingInMenu(page)).toHaveText('Atender')

		await issue(page, w, false)
		await issue(page, w, false)
		await expect(waitingInMenu(page)).toHaveText(/^Atender\s*2\s*en espera$/, NEXT_ANSWER)

		await menu(page).getByRole('link', { name: 'Atender', exact: true }).click()
		await tileOf(page, w.servicio.name).getByRole('button', { name: w.box.name }).click()
		await page.getByRole('button', { name: 'Llamar siguiente' }).click()
		await expect(waitingInMenu(page)).toHaveText(/^Atender\s*1\s*en espera$/)
	})

	test('says so while the server does not answer, and shows the ventanillas once it does', async ({ page }) => {
		await page.route(CONSOLE, (route) => route.abort())
		await page.goto('/apps/totem/box')
		await expect(page.getByRole('main').getByText('Sin conexión con el servidor. Reintentando…')).toBeVisible()

		await page.unroute(CONSOLE)
		await expect(tileOf(page, w.servicio.name)).toBeVisible({ timeout: 30_000 })
		await expect(page.getByText('Sin conexión con el servidor. Reintentando…')).toHaveCount(0)
	})
})

test.describe('the staff app fits any screen', () => {
	// A laptop with a mouse keeps Nextcloud's standard control size; tablets and phones are touch and get the large one.
	const SCREENS = [
		{ width: 1366, height: 768, touch: false, minimum: 34 },
		{ width: 768, height: 900, touch: true, minimum: 48 },
		{ width: 360, height: 740, touch: true, minimum: 48 },
	]

	for (const { width, height, touch, minimum } of SCREENS) {
		test(`at ${width}x${height} (${touch ? 'touch' : 'mouse'}) no section scrolls sideways and every control is at least ${minimum}px`, async ({ browser }) => {
			const page = await (await browser.newContext({ viewport: { width, height }, hasTouch: touch, locale: 'es-CL' })).newPage()
			await login(page)

			for (const section of SECTIONS) {
				await page.goto(section.path)
				await expect(page.locator('.totem-pane')).toBeVisible()
				await page.waitForTimeout(400)

				const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
				expect(overflow, `${section.link} overflows the page`).toBeLessThanOrEqual(0)

				const small = await page.evaluate((least) => [...document.querySelectorAll('.totem-pane button, .totem-pane a.button-vue')]
					.filter((el) => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden')
					.map((el) => ({ text: el.textContent.trim().slice(0, 24), height: Math.round(el.getBoundingClientRect().height) }))
					.filter((el) => el.height > 0 && el.height < least - 0.5), minimum)
				expect(small, `${section.link} has controls under ${minimum}px`).toEqual([])
			}
			await page.context().close()
		})
	}
})
