// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// «Pertenece a»: which of the unidades a ventanilla attends it belongs to, chosen in the editor of a unidad (#296).

const { test, expect } = require('@playwright/test')
const { call, callNew, login, recordVoiceWorkers, sidebarOf, tileOf, world } = require('./helpers')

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

	const group = (page) => sidebarOf(page).getByRole('group', { name: 'Ventanilla 2', exact: true })
	const choice = (page) => group(page).getByLabel('Pertenece a')
	const chosen = (page) => choice(page).locator('option:checked')
	const toggle = (page, w) => group(page).getByRole('group', { name: 'También atiende' }).getByText(w.servicio.name, { exact: true }).click()
	const save = (page) => sidebarOf(page).getByRole('button', { name: 'Guardar unidad' }).click()
	const stored = async (page) => (await call(page, 'GET', '/apps/totem/boxes')).find(({ id }) => id === muestras.box.id).servicioIds

	async function openMuestras(page) {
		await page.goto('/apps/totem/admin#servicios')
		await tileOf(page, muestras.servicio.name).getByRole('button', { name: `Editar ${muestras.servicio.name}` }).click()
		await expect(group(page)).toBeVisible()
	}

	/** The ventanilla of Toma de Muestras also attends Farmacia. */
	const helpFarmacia = (page) => call(page, 'PUT', `/apps/totem/boxes/${muestras.box.id}`, { name: 'Ventanilla 2', servicioIds: [muestras.servicio.id, farmacia.servicio.id] })

	test('is changed while it holds a turno: both screens list it there, it attends both, and the voice names the new one', async ({ browser, page }) => {
		test.setTimeout(150_000)
		await call(page, 'PUT', `/apps/totem/boxes/${farmacia.box.id}`, { name: 'Ventanilla 1', servicioIds: [farmacia.servicio.id] })
		await helpFarmacia(page)
		const held = await callNew(page, muestras)

		await openMuestras(page)
		await choice(page).selectOption(farmacia.servicio.name)
		await save(page)

		await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
		await expect(group(page)).toHaveCount(0)
		await expect(tileOf(page, muestras.servicio.name).getByRole('listitem')).toHaveCount(0)
		await expect(tileOf(page, farmacia.servicio.name).getByRole('listitem')).toHaveText(['Ventanilla 1', new RegExp(`^\\s*Ventanilla 2\\s*También ${muestras.servicio.name}\\s*$`)])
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

	test('is a choice only while it attends more than one, and is the open one again once the chosen one is unticked', async ({ page }) => {
		await openMuestras(page)
		await expect(choice(page)).toHaveCount(0)

		await toggle(page, farmacia)
		await expect(chosen(page)).toHaveText(muestras.servicio.name)
		await expect(choice(page).locator('option')).toHaveText([muestras.servicio.name, farmacia.servicio.name])
		// With the keyboard: the first letter of its name.
		await choice(page).press('F')
		await expect(chosen(page)).toHaveText(farmacia.servicio.name)

		await toggle(page, farmacia)
		await expect(choice(page)).toHaveCount(0)
		await toggle(page, farmacia)
		await expect(chosen(page)).toHaveText(muestras.servicio.name)
		await save(page)

		await expect(sidebarOf(page).getByText('Guardado.')).toBeVisible()
		expect(await stored(page)).toEqual([muestras.servicio.id, farmacia.servicio.id])
	})

	test('is not changed to one that has a ventanilla of the same name, and the form says why', async ({ page }) => {
		await helpFarmacia(page)
		await openMuestras(page)
		await choice(page).selectOption(farmacia.servicio.name)
		await save(page)

		await expect(sidebarOf(page).getByRole('alert')).toHaveText('Ya existe una ventanilla con ese nombre.')
		await expect(chosen(page)).toHaveText(farmacia.servicio.name)
		expect(await stored(page)).toEqual([muestras.servicio.id, farmacia.servicio.id])
	})
})
