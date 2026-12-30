// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// «Atender» with a ventanilla chosen: the turno, the day's figures, the queue and the last turnos in one view.

const { test, expect } = require('@playwright/test')
const { call, callNew, callNext, chooseVentanilla, issue, login, openDisplay, secondVentanilla, titleOf, world } = require('./helpers')

const STATE = /\/apps\/totem\/console\/\d+\/state$/
const CALL = /\/apps\/totem\/console\/\d+\/call$/
const SKIP = /\/apps\/totem\/console\/\d+\/skip$/

/** What the one large button may say. */
const PRIMARY = /^(Llamar siguiente|Iniciar atención|Finalizar atención|No hay turnos en espera)$/

const main = (page) => page.getByRole('main')
const turno = (page) => main(page).getByRole('status')
const figures = (page) => main(page).getByRole('definition')
const queue = (page) => main(page).getByRole('region', { name: 'En espera' })
const skipped = (page) => main(page).getByRole('region', { name: 'Saltados' })
const last = (page) => main(page).getByRole('region', { name: 'Tus últimos turnos' })
const primary = (page) => main(page).getByRole('button', { name: PRIMARY })
const button = (page, name) => main(page).getByRole('button', { name, exact: true })

/** A turno under «Saltados», skipped less than a minute ago, with its button. */
const skippedRow = (label) => new RegExp(`^\\s*${label}\\s*Saltado hace 0 min\\s*Llamar\\s*$`)

let w

/** Issues `n` general turnos of the world's servicio. */
async function issueMany(page, n) {
	for (let i = 0; i < n; i++) {
		await issue(page, w, false)
	}
}

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
})
test.afterEach(async ({ page }) => {
	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await w.cleanup()
})

test('a turno goes from the queue to the last ones with one large action at a time, and the figures follow', async ({ page }) => {
	const [general, preferente] = [`${w.prefix}-G-001`, `${w.prefix}-P-001`]
	await issue(page, w, false)
	await issue(page, w, true)
	await chooseVentanilla(page, w)

	// The preferente came second and is called first: the server says so and why.
	await expect(turno(page)).toContainText('Siguiente')
	await expect(turno(page)).toContainText(preferente)
	await expect(turno(page)).toContainText('Espera hace 0 min')
	await expect(turno(page)).toContainText('Por qué: toca atención preferente.')
	await expect(figures(page)).toHaveText(['2', '0 min', '0', '0'])
	await expect(queue(page).getByRole('listitem')).toContainText([general, preferente])
	await expect(queue(page).getByRole('listitem').filter({ hasText: 'SIGUIENTE' })).toContainText([preferente])
	await expect(last(page)).toContainText('Aún no hay.')
	await expect(page.getByRole('complementary')).toHaveCount(0)
	await expect(primary(page)).toHaveText(['Llamar siguiente'])
	await expect(button(page, 'Llamar de nuevo')).toBeDisabled()
	await expect(button(page, 'No se presentó')).toBeDisabled()

	await button(page, 'Llamar siguiente').click()
	await expect(turno(page)).toContainText('Llamado')
	await expect(turno(page)).toContainText(preferente)
	await expect(turno(page)).not.toContainText('Por qué')
	await expect(main(page).getByRole('timer')).toHaveText(/^\d\d:\d\d$/)
	await expect(queue(page).getByRole('listitem')).toContainText([general])
	await expect(primary(page)).toHaveText(['Iniciar atención'])
	await expect(button(page, 'Llamar de nuevo')).toBeEnabled()
	await expect(button(page, 'No se presentó')).toBeEnabled()

	await button(page, 'Iniciar atención').click()
	await expect(turno(page)).toContainText('En atención')
	await expect(primary(page)).toHaveText(['Finalizar atención'])
	await expect(figures(page)).toHaveText(['1', '0 min', '0', '0'])

	await button(page, 'Finalizar atención').click()
	await expect(figures(page)).toHaveText(['1', '0 min', '1', '0'])
	await expect(last(page).getByRole('listitem')).toHaveText([new RegExp(`${preferente}\\s*Atendido`)])

	// The last turnos are ordered by the second they were closed in: the next is closed in a later one.
	const closed = Math.floor(Date.now() / 1000)
	await button(page, 'Llamar siguiente').click()
	await expect.poll(() => Math.floor(Date.now() / 1000)).toBeGreaterThan(closed)
	await button(page, 'No se presentó').click()
	await expect(figures(page)).toHaveText(['0', '0 min', '1', '1'])
	await expect(last(page).getByRole('listitem')).toHaveText([new RegExp(`${general}\\s*No se presentó`), new RegExp(`${preferente}\\s*Atendido`)])
	await expect(turno(page)).toContainText('Sin turnos')
	await expect(turno(page)).toContainText('No hay turnos en espera en las unidades de esta ventanilla.')
	await expect(primary(page)).toHaveText(['No hay turnos en espera'])
	await expect(primary(page)).toBeDisabled()
	await expect(button(page, 'Saltar')).toBeDisabled()
})

test('«Saltar» frees the ventanilla and lists the turno under «Saltados» at every ventanilla of its unidad', async ({ page }) => {
	const second = await call(page, 'POST', '/apps/totem/boxes', { name: `Otra ${w.prefix}`, servicioIds: [w.servicio.id] })
	const elsewhere = await world(page)
	try {
		await issueMany(page, 2)
		await chooseVentanilla(page, w)
		await expect(turno(page)).toContainText('Siguiente')
		await expect(skipped(page)).toContainText('Aquí quedan los turnos que saltes, para llamarlos después.')

		await button(page, 'Llamar siguiente').click()
		await expect(turno(page)).toContainText('Llamado')
		await expect(main(page).getByRole('button', { name: /^(Llamar de nuevo|Saltar|No se presentó)$/ })).toHaveText(['Llamar de nuevo', 'Saltar', 'No se presentó'])
		await button(page, 'Saltar').click()
		await expect(primary(page)).toHaveText(['Llamar siguiente'])
		await expect(turno(page)).toContainText(`${w.prefix}-G-002`)
		const row = [skippedRow(`${w.prefix}-G-001`)]
		await expect(skipped(page).getByRole('listitem')).toHaveText(row)
		await expect(skipped(page)).not.toContainText('Aquí quedan')
		await expect(queue(page).getByRole('listitem')).toContainText([`${w.prefix}-G-002`])
		await expect(figures(page)).toHaveText(['1', '0 min', '0', '0'])
		await expect(last(page)).toContainText('Aún no hay.')

		await button(page, 'Llamar siguiente').click()
		await expect(button(page, 'Saltar')).toBeEnabled()
		await button(page, 'Iniciar atención').click()
		await expect(turno(page)).toContainText('En atención')
		await expect(button(page, 'Saltar')).toBeDisabled()

		await button(page, 'Cambiar ventanilla').click()
		await main(page).getByRole('button', { name: second.name }).click()
		await expect(skipped(page).getByRole('listitem')).toHaveText(row)

		await button(page, 'Cambiar ventanilla').click()
		await main(page).getByRole('button', { name: elsewhere.box.name }).click()
		await expect(skipped(page)).toContainText('Aquí quedan los turnos que saltes, para llamarlos después.')
		await expect(skipped(page).getByRole('listitem')).toHaveCount(0)
	} finally {
		await elsewhere.cleanup()
		await call(page, 'DELETE', `/apps/totem/boxes/${second.id}`)
	}
})

test('with the ventanilla free, «Saltar» sets the next turno aside, and the pantalla announces only the one called after it', async ({ browser, page }) => {
	const [first, second] = [`${w.prefix}-G-001`, `${w.prefix}-G-002`]
	const room = await openDisplay(browser, w)
	try {
		await issueMany(page, 2)
		await chooseVentanilla(page, w)
		await expect(turno(page)).toContainText('Siguiente')
		await expect(turno(page)).toContainText(first)

		await button(page, 'Saltar').click()
		await expect(turno(page)).toContainText(second)
		await expect(turno(page)).toContainText('Siguiente')
		await expect(skipped(page).getByRole('listitem')).toHaveText([skippedRow(first)])
		await expect(queue(page).getByRole('listitem')).toContainText([second])
		await expect(figures(page)).toHaveText(['1', '0 min', '0', '0'])

		// The next llamado reaches the pantalla, which would hold an earlier one on its card first and list it after.
		await button(page, 'Llamar siguiente').click()
		await expect(room.getByRole('status')).toContainText(second)
		await expect(room.locator('.stage')).not.toContainText(first)
	} finally {
		await room.context().close()
	}
})

test('a turno skipped at one ventanilla is called from another of its unidad: the pantalla shows it there, and it leaves «Saltados» on both', async ({ browser, page }) => {
	const label = `${w.prefix}-G-001`
	const other = await secondVentanilla(page, w)
	const room = await openDisplay(browser, w)
	const card = room.getByRole('status')
	try {
		await issue(page, w, false)
		await chooseVentanilla(page, w)
		await button(page, 'Llamar siguiente').click()
		await expect(card).toContainText(w.box.name)
		await button(page, 'Saltar').click()
		await expect(skipped(page).getByRole('listitem')).toHaveText([skippedRow(label)])

		await button(page, 'Cambiar ventanilla').click()
		await main(page).getByRole('button', { name: other.box.name }).click()
		await expect(skipped(page)).toContainText('Llámalos cuando la persona vuelva.')
		await button(page, `Llamar ${label}`).click()
		await expect(turno(page)).toContainText('Llamado')
		await expect(turno(page)).toContainText(label)
		await expect(turno(page).getByRole('timer')).toContainText('00:')
		await expect(primary(page)).toHaveText(['Iniciar atención'])
		await expect(skipped(page).getByRole('listitem')).toHaveCount(0)
		await expect(card).toContainText(other.box.name, { timeout: 30_000 })
		await expect(card).toContainText(label)

		await button(page, 'Cambiar ventanilla').click()
		await main(page).getByRole('button', { name: w.box.name }).click()
		await expect(skipped(page)).toContainText('Aquí quedan los turnos que saltes, para llamarlos después.')
		await expect(skipped(page).getByRole('listitem')).toHaveCount(0)
	} finally {
		await room.context().close()
		await other.cleanup()
	}
})

test('with a turno held, every «Llamar» of «Saltados» is off and the panel says why', async ({ page }) => {
	await issueMany(page, 3)
	await chooseVentanilla(page, w)
	for (const n of [1, 2]) {
		await expect(turno(page)).toContainText(`${w.prefix}-G-00${n}`)
		await button(page, 'Saltar').click()
	}
	const calls = skipped(page).getByRole('button')
	await expect(calls).toHaveCount(2)
	const each = async (check) => {
		for (const n of [1, 2]) {
			await check(button(page, `Llamar ${w.prefix}-G-00${n}`))
		}
	}
	await each((one) => expect(one).toBeEnabled())
	await expect(skipped(page)).toContainText('Llámalos cuando la persona vuelva.')

	for (const [action, heading] of [['Llamar siguiente', 'Llamado'], ['Iniciar atención', 'En atención']]) {
		await button(page, action).click()
		await expect(turno(page)).toContainText(heading)
		await each((one) => expect(one).toBeDisabled())
		await expect(skipped(page)).toContainText('Podrás llamarlos al terminar el turno actual.')
		await expect(skipped(page)).not.toContainText('Llámalos')
	}

	await button(page, 'Finalizar atención').click()
	await each((one) => expect(one).toBeEnabled())
})

test('a «Llamar» of «Saltados» spins alone while it is sent, and says so when another ventanilla called that turno first', async ({ page }) => {
	const label = `${w.prefix}-G-001`
	const other = await secondVentanilla(page, w)
	try {
		await issueMany(page, 2)
		await chooseVentanilla(page, w)
		await expect(turno(page)).toContainText(label)
		await button(page, 'Saltar').click()
		let release
		const released = new Promise((resolve) => {
			release = resolve
		})
		await page.route(new RegExp(`/console/${w.box.id}/call$`), async (route) => {
			await released
			await call(page, 'POST', `/apps/totem/console/${other.box.id}/call`, route.request().postDataJSON())
			await route.continue()
		})

		await button(page, `Llamar ${label}`).click()
		await expect(button(page, `Llamar ${label}`).locator('.loading-icon')).toBeVisible()
		await expect(main(page).locator('.loading-icon')).toHaveCount(1)
		await expect(primary(page)).toBeDisabled()

		release()
		await expect(main(page).getByRole('alert')).toHaveText('Otra ventanilla ya llamó ese turno.')
		await expect(skipped(page).getByRole('listitem')).toHaveCount(0)
		await expect(turno(page)).toContainText('Siguiente')
		await expect(turno(page)).toContainText(`${w.prefix}-G-002`)
	} finally {
		await other.cleanup()
	}
})

test('a «Saltar» of a turno that another ventanilla called first says so, and skips neither it nor the one after it', async ({ page }) => {
	const other = await secondVentanilla(page, w)
	try {
		await issueMany(page, 2)
		await chooseVentanilla(page, w)
		await expect(turno(page)).toContainText(`${w.prefix}-G-001`)
		await page.route(SKIP, async (route) => {
			await callNext(page, other, false)
			await route.continue()
		})

		await button(page, 'Saltar').click()
		await expect(main(page).getByRole('alert')).toHaveText('El turno ya cambió. Actualiza la pantalla.')
		await expect(turno(page)).toContainText('Siguiente')
		await expect(turno(page)).toContainText(`${w.prefix}-G-002`)
		await expect(skipped(page).getByRole('listitem')).toHaveCount(0)
	} finally {
		await other.cleanup()
	}
})

test('a «Saltar» that arrives after the turno was closed and another called says so, and skips neither', async ({ page }) => {
	await issueMany(page, 2)
	await chooseVentanilla(page, w)
	await button(page, 'Llamar siguiente').click()
	await expect(button(page, 'Saltar')).toBeEnabled()
	// The ventanilla's other computer is quicker: the press on its way names the turno this page shows.
	await page.route(SKIP, async (route) => {
		await call(page, 'POST', `/apps/totem/console/${w.box.id}/absent`)
		await call(page, 'POST', `/apps/totem/console/${w.box.id}/call`)
		await route.continue()
	})

	await button(page, 'Saltar').click()
	await expect(main(page).getByRole('alert')).toHaveText('El turno ya cambió. Actualiza la pantalla.')
	await expect(turno(page)).toContainText(`${w.prefix}-G-002`)
	await expect(turno(page)).toContainText('Llamado')
	await expect(last(page).getByRole('listitem')).toHaveText([new RegExp(`${w.prefix}-G-001\\s*No se presentó`)])
	await expect(skipped(page).getByRole('listitem')).toHaveCount(0)
})

test('a pressed action keeps its label with a spinner, is sent once, and says why when it is refused', async ({ page }) => {
	await issue(page, w, false)
	await chooseVentanilla(page, w)
	await expect(button(page, 'Llamar siguiente')).toBeEnabled()
	let sent = 0
	let release
	const released = new Promise((resolve) => {
		release = resolve
	})
	await page.route(CALL, async (route) => {
		sent++
		await released
		await route.fulfill({ status: 422, json: { message: 'Otra ventanilla tomó ese turno. Inténtalo de nuevo.' } })
	})

	await button(page, 'Llamar siguiente').evaluate((element) => {
		element.click()
		element.click()
	})
	await expect(primary(page)).toBeDisabled()
	await expect(primary(page)).toHaveText('Llamar siguiente')
	await expect(primary(page).locator('.loading-icon')).toBeVisible()
	await expect(main(page).locator('.loading-icon')).toHaveCount(1)

	release()
	await expect(main(page).getByRole('alert')).toHaveText('Otra ventanilla tomó ese turno. Inténtalo de nuevo.')
	await expect(primary(page)).toBeEnabled()
	await expect(main(page).locator('.loading-icon')).toHaveCount(0)
	expect(sent).toBe(1)

	await page.unroute(CALL)
	await button(page, 'Llamar siguiente').click()
	await expect(turno(page)).toContainText(`${w.prefix}-G-001`)
	await expect(main(page).getByRole('alert')).toHaveCount(0)
})

test('says so while the server does not answer, with the last turno in view', async ({ page }) => {
	const label = await callNew(page, w)
	await chooseVentanilla(page, w)
	await expect(turno(page)).toContainText(label)

	await page.route(STATE, (route) => route.abort())
	const note = main(page).getByText('Sin conexión con el servidor. Reintentando…')
	await expect(note).toBeVisible()
	await expect(turno(page)).toContainText(label)

	await page.unroute(STATE)
	await expect(note).toHaveCount(0, { timeout: 30_000 })
})

/** Answers each state with the widest label a turno can have in the place of its own. */
async function widestLabel(page) {
	await page.route(STATE, async (route) => {
		const response = await route.fetch()
		const body = await response.json()
		const shown = body.current ?? body.next
		shown.label = 'WWWW-G-014'
		await route.fulfill({ response, json: body })
	})
}

/** Each text of the ventanilla's page that is wider than its box or leaves it, and the page's own sideways scroll. */
function wider(page) {
	return main(page).evaluate((element) => {
		const texts = [...element.querySelectorAll('*')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
		if (texts.length === 0) {
			return ['no text in main']
		}
		const right = element.getBoundingClientRect().right
		return texts
			.filter((el) => getComputedStyle(el).position !== 'absolute')
			.filter((el) => el.getBoundingClientRect().right > right + 1 || (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2))
			.map((el) => el.textContent.trim().slice(0, 24))
			.concat(document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : [])
	})
}

for (const [width, height] of [[1440, 900], [1366, 768]]) {
	test(`at ${width}x${height} everything is in view without scrolling, and a long queue and many skipped turnos scroll inside their own panels`, async ({ page }) => {
		await page.setViewportSize({ width, height })
		// Three closed and five skipped, then a queue of 25.
		for (let i = 0; i < 8; i++) {
			await issue(page, w, false)
			const { id } = await callNext(page, w, false)
			await call(page, 'POST', `/apps/totem/console/${w.box.id}/${i < 3 ? 'absent' : 'skip'}`, { turnoId: id })
		}
		await issueMany(page, 25)
		await widestLabel(page)
		await chooseVentanilla(page, w)
		for (const [action, then] of [[null, 'Llamar siguiente'], ['Llamar siguiente', 'Iniciar atención'], ['Saltar', 'Llamar siguiente']]) {
			if (action) {
				await button(page, action).click()
			}
			await expect(primary(page)).toHaveText([then])
			await expect(turno(page)).toContainText('WWWW-G-014')
			expect(await main(page).evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(0)
			for (const part of [turno(page), primary(page), button(page, 'Llamar de nuevo'), button(page, 'Saltar'), button(page, 'No se presentó'), queue(page), skipped(page), last(page)]) {
				await expect(part).toBeInViewport({ ratio: 1 })
			}
			expect(await wider(page)).toEqual([])
		}

		// The whole of each list is there: its last turno comes into view with the page still.
		await expect(queue(page).getByRole('listitem')).toHaveCount(24)
		await expect(skipped(page).getByRole('listitem')).toHaveCount(6)
		for (const newest of [
			queue(page).getByRole('listitem').filter({ hasText: `${w.prefix}-G-033` }),
			skipped(page).getByRole('listitem').filter({ hasText: `${w.prefix}-G-009` }),
		]) {
			await expect(newest).not.toBeInViewport()
			await newest.scrollIntoViewIfNeeded()
			await expect(newest).toBeInViewport()
		}
		expect(await main(page).evaluate((element) => element.scrollTop)).toBe(0)
	})
}

test('on a phone the panels stack, with the action before the list', async ({ browser }) => {
	const phone = await (await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, locale: 'es-CL' })).newPage()
	await login(phone)
	await issueMany(phone, 12)
	const { id } = await callNext(phone, w, false)
	await call(phone, 'POST', `/apps/totem/console/${w.box.id}/skip`, { turnoId: id })
	await widestLabel(phone)
	await chooseVentanilla(phone, w)
	await expect(turno(phone)).toContainText('WWWW-G-014')

	const tops = []
	for (const part of [figures(phone).first(), turno(phone), primary(phone), button(phone, 'Llamar de nuevo'), button(phone, 'No se presentó'), queue(phone), skipped(phone), last(phone)]) {
		tops.push((await part.boundingBox()).y)
	}
	expect(tops).toEqual([...tops].sort((a, b) => a - b))
	expect(new Set(tops).size).toBe(tops.length)
	expect(await wider(phone)).toEqual([])
	// The page is what scrolls: the list has its whole height.
	expect(await queue(phone).getByRole('list').evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(0)
	const buttons = await main(phone).getByRole('button').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height))
	expect(buttons).toHaveLength(6)
	expect(Math.min(...buttons)).toBeGreaterThanOrEqual(47.5)
	await phone.unrouteAll({ behavior: 'ignoreErrors' })
	await phone.context().close()
})

test('the figures are the ventanilla\'s own: another of the same unidad starts at zero', async ({ page }) => {
	const other = await call(page, 'POST', '/apps/totem/boxes', { name: `Otra ${w.prefix}`, servicioIds: [w.servicio.id] })
	try {
		await callNew(page, w)
		await call(page, 'POST', `/apps/totem/console/${w.box.id}/absent`)
		await chooseVentanilla(page, w)
		await expect(figures(page)).toHaveText(['0', '0 min', '0', '1'])

		await button(page, 'Cambiar ventanilla').click()
		await main(page).getByRole('button', { name: other.name }).click()
		await expect(figures(page)).toHaveText(['0', '0 min', '0', '0'])
		await expect(last(page)).toContainText('Aún no hay.')
	} finally {
		await call(page, 'DELETE', `/apps/totem/boxes/${other.id}`)
	}
})

for (const [width, height] of [[1440, 900], [360, 740]]) {
	test(`at ${width}x${height} «Cambiar ventanilla» looks like «Iniciar atención», clear of the name, and the turno held stays`, async ({ page }) => {
		await page.setViewportSize({ width, height })
		const label = await callNew(page, w)
		await chooseVentanilla(page, w)
		await expect(turno(page)).toContainText(label)
		const change = button(page, 'Cambiar ventanilla')

		await page.mouse.move(0, 0) // a button under the pointer has its hover colour
		const colour = () => button(page, 'Iniciar atención').evaluate((element) => getComputedStyle(element).backgroundColor)
		await expect.poll(async () => await change.evaluate((element) => getComputedStyle(element).backgroundColor) === await colour()).toBe(true)
		await expect(change.locator('.swap-horizontal-icon')).toBeVisible()
		await expect(change).toBeInViewport({ ratio: 1 })
		const [name, box] = [await titleOf(page, w.box.name).boundingBox(), await change.boundingBox()]
		expect(box.x >= name.x + name.width || box.y >= name.y + name.height, 'beside the name or below it').toBe(true)

		await change.click()
		await expect(titleOf(page, 'Elige tu ventanilla')).toBeVisible()
		await main(page).getByRole('button', { name: w.box.name }).click()
		await expect(turno(page)).toContainText('Llamado')
		await expect(turno(page)).toContainText(label)
	})
}
