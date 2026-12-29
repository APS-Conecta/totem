// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// «Pertenece a»: which of the unidades a ventanilla attends it belongs to, chosen in the editor of the ventanilla (#296,
// #315).

const { test, expect } = require('@playwright/test')
const { call, callNew, login, only, recordVoiceWorkers, rowOf, saveVentanilla, sidebarOf, tileOf, world } = require('./helpers')

test.describe('the unidad a ventanilla belongs to', () => {
	let muestras
	let farmacia

	test.beforeEach(async ({ page }) => {
		await login(page)
		// Both unidades have their «Ventanilla 2», until a test renames one.
		muestras = await world(page, { servicioName: (run) => `Toma de Muestras ${run}`, boxName: 'Ventanilla 2', pantalla: { volume: 100, voice: 'mujer' } })
		farmacia = await world(page, { boxName: 'Ventanilla 2' })
	})

	test.afterEach(async () => {
		await muestras.cleanup()
		await farmacia.cleanup()
	})

	const choice = (page) => sidebarOf(page).getByLabel('Pertenece a')
	const chosen = (page) => choice(page).locator('option:checked')
	const helps = (page, w) => sidebarOf(page).getByRole('group', { name: 'También atiende' }).getByRole('checkbox', { name: w.servicio.name })
	const tick = (page, w) => sidebarOf(page).getByRole('group', { name: 'También atiende' }).getByText(w.servicio.name, { exact: true }).click()
	const stored = async (page) => (await call(page, 'GET', '/apps/totem/boxes')).find(({ id }) => id === muestras.box.id).servicioIds

	async function openMuestras(page) {
		await page.goto('/apps/totem/admin#servicios')
		await rowOf(page, muestras.servicio.name, 'Ventanilla 2').click()
		await expect(chosen(page)).toHaveText(muestras.servicio.name)
	}

	/** The ventanilla of Toma de Muestras also attends Farmacia. */
	const helpFarmacia = (page) => call(page, 'PUT', `/apps/totem/boxes/${muestras.box.id}`, { name: 'Ventanilla 2', servicioIds: [muestras.servicio.id, farmacia.servicio.id] })

	test('is changed while it holds a turno: both screens list it there, it attends both once the first is ticked, and the voice names the new one', async ({ browser, page }) => {
		test.setTimeout(150_000)
		await call(page, 'PUT', `/apps/totem/boxes/${farmacia.box.id}`, { name: 'Ventanilla 1', servicioIds: [farmacia.servicio.id] })
		const held = await callNew(page, muestras)

		await openMuestras(page)
		await choice(page).selectOption(farmacia.servicio.name)
		await tick(page, muestras)
		await saveVentanilla(page)

		await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
		await expect(sidebarOf(page).getByText(`Editar ventanilla de ${farmacia.servicio.name}`)).toBeVisible()
		await expect(tileOf(page, muestras.servicio.name).getByRole('listitem')).toHaveCount(0)
		await expect(tileOf(page, farmacia.servicio.name).getByRole('listitem')).toHaveText([...only(farmacia.servicio.name, 'Ventanilla 1'), `Ventanilla 2 También ${muestras.servicio.name}`])
		expect(await stored(page)).toEqual([farmacia.servicio.id, muestras.servicio.id])

		await page.goto('/apps/totem/box')
		await expect(tileOf(page, farmacia.servicio.name).getByRole('button', { name: /Ventanilla 2/ })).toContainText(`Atiende ${held}`)
		await expect(tileOf(page, muestras.servicio.name).getByRole('button', { name: /Ventanilla/ })).toHaveCount(0)

		const room = await (await browser.newContext({ locale: 'es-CL' })).newPage()
		await recordVoiceWorkers(room)
		await room.goto('/apps/totem/display/' + muestras.screen.slug)
		await expect(room.getByText(held).first()).toBeVisible()
		await callNew(page, muestras)
		// «Ventanilla 2» while another ventanilla of the instance, one of a test in another worker, has a 2 in its name.
		await expect.poll(() => room.evaluate(() => window.__voiceWorkers.flatMap(({ said }) => said)), { timeout: 90_000, intervals: [1000] })
			.toContainEqual(expect.stringMatching(new RegExp(`^${muestras.servicio.name}, general 2\\. Dirígete a [Vv]entanilla 2 de ${farmacia.servicio.name}\\.$`)))
	})

	test('is changed in one save, and the ventanilla leaves the first one, unticked, with the turno it holds', async ({ page }) => {
		await call(page, 'PUT', `/apps/totem/boxes/${farmacia.box.id}`, { name: 'Ventanilla 1', servicioIds: [farmacia.servicio.id] })
		await helpFarmacia(page)
		const held = await callNew(page, muestras)
		await openMuestras(page)
		await expect(choice(page).locator('option', { hasText: farmacia.servicio.name })).toHaveCount(1)
		await expect(helps(page, muestras)).toHaveCount(0)
		await expect(helps(page, farmacia)).toBeChecked()

		await choice(page).selectOption(farmacia.servicio.name)
		await expect(helps(page, farmacia)).toHaveCount(0)
		await expect(helps(page, muestras)).not.toBeChecked()
		// Chosen by mistake: going back shows what there was.
		await choice(page).selectOption(muestras.servicio.name)
		await expect(helps(page, farmacia)).toBeChecked()
		await choice(page).selectOption(farmacia.servicio.name)
		await saveVentanilla(page)

		await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
		await expect(tileOf(page, muestras.servicio.name).getByRole('listitem')).toHaveCount(0)
		await expect(tileOf(page, farmacia.servicio.name).getByRole('listitem')).toHaveText(only(farmacia.servicio.name, 'Ventanilla 1', 'Ventanilla 2'))
		expect(await stored(page)).toEqual([farmacia.servicio.id])
		expect((await call(page, 'GET', `/apps/totem/console/${muestras.box.id}/state`)).current.label).toBe(held)
	})

	test('is not changed to one that has a ventanilla of the same name, and the form says why', async ({ page }) => {
		await helpFarmacia(page)
		await openMuestras(page)
		await choice(page).selectOption(farmacia.servicio.name)
		await saveVentanilla(page)

		await expect(sidebarOf(page).getByRole('alert')).toHaveText('Ya existe una ventanilla con ese nombre.')
		await expect(chosen(page)).toHaveText(farmacia.servicio.name)
		expect(await stored(page)).toEqual([muestras.servicio.id, farmacia.servicio.id])
	})
})
