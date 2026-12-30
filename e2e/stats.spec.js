// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The statistics board, end to end: tickets are issued and called through the real endpoints, then the
// board is read the way staff read it (period selector, arrows, the CSV link). The instance keeps what
// earlier runs left, so every assertion is about rows with this run's own names.
//
//   a sector (a servicio flagged as one) with 4 tickets: P1 served, G1 absent, G2 skipped after its call, G3 skipped with no call
//   an ordinary servicio with 1 general ticket, still waiting
//
// The counts belong to one Día: a test whose Día changes under it starts over with a new sector and servicio.

const { test, expect } = require('@playwright/test')
const fs = require('node:fs')
const { STATS, call, callNext, issue, login, nextPrefix, world } = require('./helpers')

const table = (page, caption) => page.locator('table', { has: page.locator('caption', { hasText: caption }) })
const row = (page, caption, name) => table(page, caption).locator('tbody tr', { has: page.locator('th', { hasText: name }) })
const cells = (r) => r.locator('th, td').allInnerTexts().then((texts) => texts.map((t) => t.trim()))

/** What a chart says of one bar to a screen reader. */
const line = (name, total, atendidos, noShow, sinAtender) => `${name}. Tickets emitidos: ${total}. Atendidos: ${atendidos}. No se presentó: ${noShow}. Sin atender: ${sinAtender}.`

/** The lines the charts give a screen reader: the unidades', or the days' in `chart` "Por día". */
const spoken = (page, chart) => page.getByRole('region', { name: chart }).locator('li .totem-sr').allInnerTexts()

/** The same lines, written from the rows of the table captioned `caption`; a day still to come has none. */
async function spokenFrom(page, caption) {
	const rows = await table(page, caption).locator('tbody tr', { has: page.locator('button') }).all()
	return Promise.all(rows.map(async (r) => {
		const [name, , , total, atendidos, noShow, sinAtender] = await cells(r)
		return line(name.replace(/\s*desactivado$/, ''), total, atendidos, noShow, sinAtender)
	}))
}

/** Chooses the period `kind` and waits for its counts. */
async function choose(page, kind, query) {
	await Promise.all([
		page.waitForResponse((answer) => answer.url().includes(`/stats?kind=${query}`)),
		page.getByRole('button', { name: kind, exact: true }).click(),
	])
}

/** From here on the page gets the instance's counts as `change` leaves them. */
async function changeBoard(page, change) {
	await page.route(STATS, async (route) => {
		const answer = await route.fetch()
		const board = await answer.json()
		change(board)
		await route.fulfill({ response: answer, json: board })
	})
}

let undo = []
let sectorName
let otherName

/** This run's sector and servicio, with their tickets. */
async function countTickets(page) {
	const w = await world(page, { servicioName: (run) => `Sector ${run}` })
	undo.push(w.cleanup)
	sectorName = w.servicio.name
	await call(page, 'PUT', `/apps/totem/servicios/${w.servicio.id}`, { ...w.servicio, isSector: true })
	otherName = sectorName.replace('Sector', 'Vacunatorio')
	const other = await call(page, 'POST', '/apps/totem/servicios', { name: otherName, prefix: nextPrefix(), color: '#6b46c1', opens: '00:00', closes: '23:59', dailyQuota: null })
	undo.push(() => call(page, 'PUT', `/apps/totem/servicios/${other.id}`, { ...other, active: false }).catch(() => {}))

	for (const [servicio, preferente] of [[w.servicio, true], [w.servicio, false], [w.servicio, false], [w.servicio, false], [other, false]]) {
		await issue(page, { servicio }, preferente)
	}
	const box = `/apps/totem/console/${w.box.id}`
	await callNext(page, w, true) // the preferente goes first
	await call(page, 'POST', `${box}/start`)
	await call(page, 'POST', `${box}/finish`)
	await callNext(page, w, false) // the first general
	await call(page, 'POST', `${box}/absent`)
	const { id } = await callNext(page, w, false) // the second
	const { next } = await call(page, 'POST', `${box}/skip`, { turnoId: id })
	await call(page, 'POST', `${box}/skip`, { turnoId: next.id }) // the third, never called
}

/**
 * The test whose `steps` read the counts of countTickets on the Día they were made: when `steps` fail and the Día has
 * changed meanwhile, it runs once more from the tickets on.
 */
function inOneDia(steps) {
	return async ({ page }) => {
		const today = async () => (await call(page, 'GET', '/apps/totem/stats?kind=day')).period.today
		const run = async () => {
			await countTickets(page)
			await steps(page)
		}
		await login(page)
		const dia = await today()
		try {
			await run()
		} catch (error) {
			if (await today() === dia) {
				throw error
			}
			await run()
		}
	}
}

test.afterEach(async () => {
	for (const step of undo) {
		await step()
	}
	undo = []
})

test('the board counts the tickets of the day, the week and the month by sector, servicio and preferente', inOneDia(async (page) => {
	await page.goto('/apps/totem/estadisticas')

	// Semana is the opening view. Columns: Preferente, General, Total, Atendidos, No se presentó, Sin atender.
	await expect(row(page, 'Tickets por sector', sectorName)).toBeVisible()
	expect(await cells(row(page, 'Tickets por sector', sectorName))).toEqual([sectorName, '1', '3', '4', '1', '2', '1'])
	expect(await cells(row(page, 'Tickets por unidad', otherName))).toEqual([otherName, '0', '1', '1', '0', '0', '1'])
	await expect(page.getByRole('button', { name: 'Semana' })).toHaveAttribute('aria-pressed', 'true')
	await expect(page.getByText('“Sin atender” son los tickets')).toContainText('y los que se saltaron sin llamarlos.')

	for (const kind of ['Día', 'Mes']) {
		await page.getByRole('button', { name: kind, exact: true }).click()
		await expect(page.getByRole('button', { name: kind, exact: true })).toHaveAttribute('aria-pressed', 'true')
		await expect(row(page, 'Tickets por sector', sectorName)).toBeVisible()
		expect(await cells(row(page, 'Tickets por sector', sectorName))).toEqual([sectorName, '1', '3', '4', '1', '2', '1'])
	}

	// The period that holds today is the last one: there is nothing after it.
	await expect(page.getByRole('button', { name: 'Período siguiente' })).toBeDisabled()
	await page.getByRole('button', { name: 'Día', exact: true }).click()
	await page.getByRole('button', { name: 'Período anterior' }).click()
	await expect(page.getByRole('button', { name: 'Período siguiente' })).toBeEnabled()
	await expect(row(page, 'Tickets por sector', sectorName)).toBeVisible()
	expect(await cells(row(page, 'Tickets por sector', sectorName))).toEqual([sectorName, '0', '0', '0', '0', '0', '0'])
}))

test('the charts show the counts of the tables, each bar split into its three parts', inOneDia(async (page) => {
	await page.goto('/apps/totem/estadisticas')
	const chart = page.getByRole('region', { name: 'Por unidad' })
	const bar = (name) => chart.getByRole('listitem').filter({ hasText: `${name}.` })
	await expect(bar(sectorName)).toContainText(line(sectorName, 4, 1, 2, 1))
	await expect(bar(otherName)).toContainText(line(otherName, 1, 0, 0, 1))

	// Every number of a chart is in a table too, sectores before the other unidades.
	expect(await spoken(page, 'Por unidad')).toEqual([...await spokenFrom(page, 'Tickets por sector'), ...await spokenFrom(page, 'Tickets por unidad')])
	expect(await spoken(page, 'Por día')).toEqual(await spokenFrom(page, 'Tickets por día'))
	await expect(chart.getByRole('heading', { level: 4 })).toHaveText(['Sectores', 'Otras unidades'])

	// The parts, told apart by the legend and by their order, in Nextcloud's own colours.
	const parts = ['Atendidos', 'No se presentó', 'Sin atender']
	await expect(chart.getByRole('list', { name: 'Partes de cada barra' }).getByRole('listitem')).toHaveText(parts)
	const drawn = (name) => bar(name).locator('[title]').evaluateAll((elements) => elements.map((e) => ({
		title: e.title,
		color: getComputedStyle(e).backgroundColor,
		left: e.getBoundingClientRect().left,
		width: e.getBoundingClientRect().width,
	})))
	const sector = await drawn(sectorName)
	expect(sector.map((p) => p.title)).toEqual(['Atendidos: 1', 'No se presentó: 2', 'Sin atender: 1'])
	expect(sector.map((p) => p.color)).toEqual(await page.evaluate(() => ['primary-element', 'element-warning', 'element-info'].map((name) => {
		const probe = document.body.appendChild(document.createElement('i'))
		probe.style.backgroundColor = `var(--color-${name})`
		const color = getComputedStyle(probe).backgroundColor
		probe.remove()
		return color
	})))
	expect(new Set(sector.map((p) => p.color)).size).toBe(3)
	expect(sector[0].left).toBeLessThan(sector[1].left)
	expect(sector[1].left).toBeLessThan(sector[2].left)

	// Two tickets take twice the width of one. A part with no ticket is not drawn.
	expect(sector[0].width).toBeGreaterThan(0)
	expect(sector[1].width).toBeCloseTo(2 * sector[0].width, 0)
	expect(sector[2].width).toBeCloseTo(sector[0].width, 0)
	expect((await drawn(otherName)).map((p) => p.title)).toEqual(['Sin atender: 1'])

	// Beside a unidad with thousands, one ticket still shows.
	await changeBoard(page, (board) => {
		const { total } = board.servicios.rows.find((unidad) => unidad.name === otherName)
		total.emitidos = total.sinAtender = 5000
	})
	await page.getByRole('button', { name: 'Actualizar' }).click()
	await expect(bar(otherName)).toContainText(line(otherName, '5.000', 0, 0, '5.000'))
	expect(Math.min(...(await drawn(sectorName)).map((p) => p.width))).toBeGreaterThanOrEqual(2)
}))

test('a week and a month have a column per day, and a day has none', inOneDia(async (page) => {
	await page.goto('/apps/totem/estadisticas')
	const chart = page.getByRole('region', { name: 'Por día' })
	const visible = async (part) => (await chart.locator(`.totem-chart__${part}`).allInnerTexts()).map((text) => text.trim())
	const totals = async () => (await spoken(page, 'Por día')).map((text) => text.match(/Tickets emitidos: ([\d.]+)\./)[1])
	const days = table(page, 'Tickets por día').locator('tbody tr')
	await expect(chart).toBeVisible()

	// A week names each day, and writes the total over each column that has tickets.
	expect((await visible('name')).map((name) => name.replace(/ \d+$/, ''))).toEqual(['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'])
	expect((await visible('n')).filter(Boolean)).toEqual((await totals()).filter((n) => n !== '0'))

	// Each column stands on the baseline.
	const gaps = await chart.locator('.totem-chart__track').evaluateAll((tracks) => tracks.map((track) => {
		const bar = track.querySelector('.totem-chart__bar')
		return track.getBoundingClientRect().top + track.clientHeight - bar.getBoundingClientRect().bottom
	}))
	expect(gaps).toHaveLength(7)
	expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(1)

	// A month names every fifth day, and writes the total over its tallest column alone.
	await choose(page, 'Mes', 'month')
	await expect(days.first()).toContainText(', 1 ')
	const month = await visible('name')
	expect(month).toHaveLength(await days.count())
	expect(month.filter(Boolean)).toEqual(['1', '6', '11', '16', '21', '26', '31'].filter((day) => Number(day) <= month.length))
	const counts = (await totals()).map((n) => Number(n.replace('.', '')))
	const written = (await visible('n')).filter(Boolean).map((n) => Number(n.replace('.', '')))
	expect(written).toEqual(counts.filter((n) => n === Math.max(...counts)))

	await choose(page, 'Día', 'day')
	await expect(page.getByText('Por día')).toHaveCount(0)
	await expect(page.getByRole('region', { name: 'Por unidad' })).toBeVisible()
}))

test('a centre with no unidades yet has no chart of them', async ({ page }) => {
	await login(page)
	await changeBoard(page, (board) => {
		board.sectores.rows = []
		board.servicios.rows = []
	})
	await page.goto('/apps/totem/estadisticas')

	await expect(page.getByText('No hay otras unidades.')).toBeVisible()
	await expect(page.getByRole('region', { name: 'Por día' })).toBeVisible()
	await expect(page.getByRole('region', { name: 'Por unidad' })).toHaveCount(0)
})

test('the CSV carries the day-by-day detail of the period and nothing that identifies anybody', inOneDia(async (page) => {
	await page.goto('/apps/totem/estadisticas')
	await expect(row(page, 'Tickets por sector', sectorName)).toBeVisible()

	const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Descargar CSV' }).click()])

	expect(download.suggestedFilename()).toMatch(/^tickets-semana-\d{4}-\d{2}-\d{2}\.csv$/)
	const csv = fs.readFileSync(await download.path(), 'utf8')
	expect(csv.startsWith('﻿Fecha;Bloque;Unidad;Atención;Emitidos;Atendidos;No se presentó;Sin atender\n')).toBe(true)
	const line = (block, name, atencion, counts) => new RegExp(`^\\d{4}-\\d{2}-\\d{2};${block};${name};${atencion};${counts}$`, 'm')
	expect(csv).toMatch(line('Sector', sectorName, 'Preferente', '1;1;0;0'))
	expect(csv).toMatch(line('Sector', sectorName, 'General', '3;0;2;1'))
	expect(csv).toMatch(line('Unidad', otherName, 'General', '1;0;0;1'))
}))

test('only a logged-in user can read the board', async ({ browser }) => {
	const anonymous = await browser.newContext()
	const page = await anonymous.newPage()

	await page.goto('/apps/totem/estadisticas')
	await expect(page).toHaveURL(/\/login/)

	for (const url of ['/apps/totem/stats', '/apps/totem/stats/csv']) {
		const answer = await anonymous.request.get(url, { maxRedirects: 0 })
		expect(answer.status(), url).not.toBe(200)
	}
	await anonymous.close()
})

test('the board fits a phone', inOneDia(async (page) => {
	await page.setViewportSize({ width: 390, height: 844 })
	await page.goto('/apps/totem/estadisticas')
	await expect(row(page, 'Tickets por sector', sectorName)).toBeVisible()

	const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
	expect(await overflow()).toBeLessThanOrEqual(0)

	// The names under the columns of a week do not touch, and each fits its place.
	const names = await page.getByRole('region', { name: 'Por día' }).locator('.totem-chart__name').evaluateAll((elements) => elements.map((e) => {
		const { left, right } = e.getBoundingClientRect()
		return { left, right, cut: e.scrollHeight - e.clientHeight }
	}))
	expect(names).toHaveLength(7)
	expect(names.map((name) => name.cut)).toEqual([0, 0, 0, 0, 0, 0, 0])
	for (const [i, name] of names.slice(1).entries()) {
		expect(name.left).toBeGreaterThan(names[i].right)
	}

	await choose(page, 'Mes', 'month')
	await expect(page.getByRole('region', { name: 'Por día' }).locator('.totem-chart__name').filter({ hasText: /^26$/ })).toBeVisible()
	expect(await overflow()).toBeLessThanOrEqual(0)
}))
