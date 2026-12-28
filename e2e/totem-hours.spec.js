// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// A unidad outside its hours stays on the totem, says its hours and cannot be chosen. It closes and opens there
// by itself with the list the totem asks for once a minute; the server's clock decides, never the tablet's. A unidad
// that has none left of its quota looks the same, with a sentence of its own, from the moment its last turno is taken.

const { test, expect } = require('@playwright/test')
const { LIST, LONG_NAME, LONG_WORD, answerQuestion, call, issue, kiosk, login, nextPrefix, openQuestion, takeTurno, world } = require('./helpers')

const ALL_DAY = { opens: '00:00', closes: '23:59' }
/** Two hours that are hours away from now, in UTC and in Chile's time zone alike. */
const NOT_NOW = new Date().getUTCHours() < 12 ? { opens: '14:00', closes: '16:00' } : { opens: '04:00', closes: '06:00' }
const HOURS = `Cerrada. Atiende de ${NOT_NOW.opens} a ${NOT_NOW.closes}`
const NONE_LEFT = 'Hoy no quedan turnos. Vuelve mañana'

let w
let run
let other
let kioskTotem

/** Gives the second unidad these hours, and a quota when they carry one, as staff do. */
const setHours = (page, hours) => call(page, 'PUT', `/apps/totem/servicios/${other.id}`, { ...other, ...hours })

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page, { servicioName: (id) => {
		run = id
		return `Farmacia ${id}`
	} })
	other = await call(page, 'POST', '/apps/totem/servicios', {
		name: 'Atención Odontológica ' + run.slice(-6),
		prefix: nextPrefix(),
		color: '#0b6e69',
		...NOT_NOW,
		dailyQuota: null,
	})
	// A totem that offers exactly these two, so another run's unidades never land on its page.
	kioskTotem = await call(page, 'POST', '/apps/totem/totems', {
		name: `Tótem ${run}`,
		servicioIds: [w.servicio.id, other.id],
		printerHost: '',
		printerPort: 9100,
	})
})

test.afterEach(async ({ page }) => {
	await call(page, 'DELETE', `/apps/totem/totems/${kioskTotem.id}`).catch(() => {})
	await call(page, 'PUT', `/apps/totem/servicios/${other.id}`, { ...other, active: false }).catch(() => {})
	await w.cleanup()
})

const atTotem = (browser) => kiosk(browser, `/apps/totem/totem/${kioskTotem.slug}`)
const card = (screen, servicio) => screen.locator('.t-card', { hasText: servicio.name })

/** Moves the tablet's clock on by `ms`, which brings the next list, and waits for the server's answer. */
async function nextList(patient, screen, ms) {
	const answer = screen.waitForResponse(LIST)
	await patient.clock.runFor(ms)
	expect((await answer).status()).toBe(200)
}

test('a closed unidad is grey with a lock and its hours, and a tap on it does nothing', async ({ browser }) => {
	const { patient, screen } = await atTotem(browser)
	try {
		const closed = card(screen, other)
		await expect(closed).toContainText(HOURS)
		await expect(closed).toBeDisabled()
		await expect(closed.locator('.lock-icon')).toBeVisible()
		await expect(closed).toHaveCSS('opacity', '1')
		const [red, green, blue] = await closed.evaluate((el) => getComputedStyle(el).backgroundColor.match(/\d+/g).map(Number))
		expect(Math.max(red, green, blue) - Math.min(red, green, blue), 'a grey, not the unidad\'s colour').toBeLessThan(16)
		await expect(card(screen, w.servicio)).not.toContainText('Cerrada')

		// Had the tap opened the closed unidad's question, the open one's card would be gone from the screen.
		await closed.click({ force: true })
		await openQuestion(screen, w.servicio.name)
		await expect(screen.locator('.t-head')).toContainText(w.servicio.name)
	} finally {
		await patient.close()
	}
})

for (const [unidades, sentence, state] of [
	['closed unidades', HOURS, { isOpen: false, noneLeft: false }],
	['unidades with no turnos left', NONE_LEFT, { isOpen: true, noneLeft: true }],
]) {
	test(`on a full page of ${unidades} each name, prefix, lock and sentence fit their card at every size`, async ({ browser }) => {
		const { patient, screen } = await atTotem(browser)
		try {
		// Nine, so the pager is there too; the widest prefix and the longest names.
			await screen.route(LIST, (route) => route.fulfill({ json: Array.from({ length: 9 }, (_, i) => ({ id: i + 1, name: i % 2 ? LONG_WORD : LONG_NAME, prefix: 'WWWW', color: '#0b6e69', ...NOT_NOW, ...state })) }))
			await screen.reload()
			await expect(screen.locator('.t-card .hours')).toHaveText(Array(6).fill(sentence))
			for (const [width, height] of [[1080, 1920], [720, 1280], [768, 1024], [800, 1280], [1920, 1080], [1366, 768], [1280, 800], [1024, 1024]]) {
				await screen.setViewportSize({ width, height })
				// The page fits each text to its card's new size when it draws its next frame (src/totem/fit.js).
				await expect.poll(() => screen.locator('.t-card').evaluateAll((cards) => cards.map((el) => {
					const box = el.getBoundingClientRect()
					const parts = [...el.querySelectorAll('.name, .pre, .lock-icon, .hours')]
					return parts.length === 4 && parts.every((part) => {
						const r = part.getBoundingClientRect()
						return r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom && part.scrollWidth <= part.clientWidth + 2
					})
				})), `${width}x${height}`).toEqual(Array(6).fill(true))
			}
		} finally {
			await patient.close()
		}
	})
}

test('a unidad closes and opens on the screen with the next list, asked for once a minute, whatever the tablet\'s clock says', async ({ browser, page }) => {
	await setHours(page, ALL_DAY)
	const { patient, screen } = await atTotem(browser)
	try {
		// The tablet believes it is inside the hours the unidad is about to get, on a day long gone.
		await patient.clock.install({ time: new Date(`2020-01-15T${NOT_NOW.opens}:00`) })
		let asked = 0
		screen.on('request', (request) => {
			asked += LIST.test(request.url()) ? 1 : 0
		})
		await screen.reload() // the page's timers run on the installed clock from here
		const changing = card(screen, other)
		await expect(changing).toBeEnabled()

		await setHours(page, NOT_NOW)
		await patient.clock.runFor(45_000)
		expect(asked, 'lists asked for in the first 45 s').toBe(1)
		await nextList(patient, screen, 15_000)
		await expect(changing).toContainText(HOURS)
		await expect(changing).toBeDisabled()
		expect(asked, 'lists asked for in the first minute').toBe(2)

		await setHours(page, ALL_DAY)
		await nextList(patient, screen, 60_000)
		await expect(changing).toBeEnabled()
		await expect(changing).not.toContainText('Cerrada')
		expect(asked, 'lists asked for in two minutes').toBe(3)
	} finally {
		await patient.close()
	}
})

test('the last turno of the day closes the card at once, and says so to a screen reader; outside its hours it says those', async ({ browser, page }) => {
	await setHours(page, { ...ALL_DAY, dailyQuota: 1 })
	const { patient, screen } = await atTotem(browser)
	try {
		await expect(card(screen, other)).toBeEnabled()
		await takeTurno(screen, other.name, 'No')
		await expect(screen.getByRole('status')).toContainText(`${other.prefix}-G-001`)

		// The ticket's screen gives the totem back after 8 seconds, long before the list of the next minute.
		const finished = screen.getByRole('button', { name: new RegExp(`${other.name}.*${NONE_LEFT}`) })
		await expect(finished).toBeDisabled({ timeout: 12_000 })
		await expect(finished.locator('.lock-icon')).toBeVisible()
		await expect(finished).not.toContainText('Cerrada')
		await expect(card(screen, w.servicio)).toBeEnabled()

		await setHours(page, { ...NOT_NOW, dailyQuota: 1 })
		await screen.reload()
		await expect(card(screen, other)).toContainText(HOURS)
		await expect(card(screen, other)).not.toContainText(NONE_LEFT)
	} finally {
		await patient.close()
	}
})

test('a patient who chose just before the last turno was given reads that none is left, and finds the card closed', async ({ browser, page }) => {
	await setHours(page, { ...ALL_DAY, dailyQuota: 1 })
	const { patient, screen } = await atTotem(browser)
	try {
		await openQuestion(screen, other.name)
		await issue(page, { servicio: other }, false)
		await answerQuestion(screen, 'No')
		await expect(screen.getByRole('alert')).toContainText(`${other.name} ya entregó todos los turnos de hoy.`)

		await screen.getByRole('button', { name: 'Volver al inicio' }).click()
		await expect(card(screen, other)).toContainText(NONE_LEFT)
		await expect(card(screen, other)).toBeDisabled()
	} finally {
		await patient.close()
	}
})
