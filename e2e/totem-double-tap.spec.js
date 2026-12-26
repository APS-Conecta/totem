// SPDX-License-Identifier: AGPL-3.0-or-later
//
// A double tap on the totem: the second tap lands on the screen the first one opened. After a servicio card it lands on
// Sí or No, after a way home ("Volver al inicio" after a refusal, "‹ Volver" on the question) on a servicio card. The
// window is measured between the taps themselves, by their click events' own time stamps, so these tests dispatch
// clicks that carry a chosen time stamp: the gap between two taps is then exact however slow the run is, and the
// page's wall clock can be moved apart from it.

const { test, expect } = require('@playwright/test')
const { LIST, answerQuestion, call, kiosk, login, openQuestion, world } = require('./helpers')

const HOME = 'Toca la unidad a la que vienes'
const QUESTION = '¿Tienes 60 años o más, una discapacidad o cuidas a una persona con discapacidad?'
const TURNOS = /\/apps\/totem\/turnos/

/**
 * Clicks each [locator, timeStamp] in turn within one task of the page, as the browser does for taps it dispatches
 * late: each click event carries the time its tap happened on the page's performance timeline, whenever it runs.
 */
async function tapAt(page, ...taps) {
	const clicks = await Promise.all(taps.map(async ([locator, at]) => [await locator.elementHandle(), at]))
	await page.evaluate((list) => {
		for (const [target, at] of list) {
			const click = new MouseEvent('click', { bubbles: true, cancelable: true })
			Object.defineProperty(click, 'timeStamp', { value: at })
			target.dispatchEvent(click)
		}
	}, clicks)
}

/** A fresh totem with the world's servicio on it; its page's wall clock held at the time it returns. */
async function freshTotem(browser, page) {
	await login(page)
	const w = await world(page)
	const { patient, screen: totem } = await kiosk(browser, '/apps/totem/totem')
	const card = totem.getByRole('button', { name: new RegExp(w.servicio.name) })
	await expect(card).toBeVisible()
	const now = await totem.evaluate(() => Date.now())
	await patient.clock.setFixedTime(now)
	const tapped = await totem.evaluate(() => performance.now())
	return { w, patient, totem, card, now, tapped }
}

const choice = (totem, name) => totem.getByRole('button', { name, exact: true })

test('Sí tapped 150 ms after a servicio card is ignored though its handler runs 600 ms later', async ({ browser, page }) => {
	const { w, patient, totem, card, now, tapped } = await freshTotem(browser, page)
	try {
		await tapAt(totem, [card, tapped])
		await expect(totem.getByText(QUESTION)).toBeVisible()

		await patient.clock.setFixedTime(now + 600) // the page was busy: the second tap's handler runs this late
		await tapAt(totem, [choice(totem, 'Sí'), tapped + 150], [choice(totem, 'No'), tapped + 500])

		await expect(totem.locator('.t-ticket')).toContainText(`${w.prefix}-G-001`)
		await expect(totem.locator('.t-ticket')).not.toContainText('Atención preferente')
	} finally {
		await patient.close()
		await w.cleanup()
	}
})

test('Sí tapped 1 s after a servicio card is answered though the wall clock stepped back 60 s', async ({ browser, page }) => {
	const { w, patient, totem, card, now, tapped } = await freshTotem(browser, page)
	try {
		await tapAt(totem, [card, tapped])
		await expect(totem.getByText(QUESTION)).toBeVisible()

		await patient.clock.setFixedTime(now - 60000 + 1000)
		await tapAt(totem, [choice(totem, 'Sí'), tapped + 1000])

		await expect(totem.locator('.t-ticket')).toContainText(`${w.prefix}-P-001`)
		await expect(totem.locator('.t-ticket')).toContainText('Atención preferente')
	} finally {
		await patient.close()
		await w.cleanup()
	}
})

test('an answer tapped twice takes one turno, and only its button shows the wait, to that patient alone', async ({ browser, page }) => {
	const { w, patient, totem, card, tapped } = await freshTotem(browser, page)
	try {
		let release
		const held = new Promise((resolve) => {
			release = resolve
		})
		let asked = 0
		await totem.route(TURNOS, async (route) => {
			asked += 1
			await held
			await route.continue()
		})
		const spinner = (name) => choice(totem, name).locator('.loading-icon')
		const sizes = () => Promise.all(['Sí', 'No'].map(async (name) => {
			const { width, height } = await choice(totem, name).boundingBox()
			return [width, height]
		}))

		await tapAt(totem, [card, tapped])
		await expect(choice(totem, 'No')).toBeVisible()
		const before = await sizes()
		await tapAt(totem, [choice(totem, 'No'), tapped + 500], [choice(totem, 'No'), tapped + 600], [choice(totem, 'Sí'), tapped + 700])

		await expect(spinner('No')).toBeVisible()
		await expect(spinner('Sí')).toHaveCount(0)
		await expect(choice(totem, 'No')).toBeDisabled()
		await expect(choice(totem, 'Sí')).toBeDisabled()
		await expect(choice(totem, 'No')).toHaveText(/^No\s*Atención general$/, { useInnerText: true })
		expect(await sizes()).toEqual(before)

		await choice(totem, '‹ Volver').click()
		await openQuestion(totem, w.servicio.name)
		await expect(choice(totem, 'No')).toBeDisabled()
		await expect(spinner('No')).toHaveCount(0)

		release()
		await expect(totem.locator('.t-ticket')).toContainText(`${w.prefix}-G-001`)
		expect(asked).toBe(1)
	} finally {
		await patient.close()
		await w.cleanup()
	}
})

// Each way home, reached from a servicio card tapped on a fresh totem.
const WAYS_HOME = [
	['Volver al inicio', async (totem, page, w) => {
		// Switched off after the totem loaded its list: the card stays until the next poll, the server refuses.
		await call(page, 'PUT', `/apps/totem/servicios/${w.servicio.id}`, { ...w.servicio, active: false })
		await answerQuestion(totem, 'No')
		await expect(totem.getByRole('alert')).toContainText('Esta unidad no está disponible.')
	}],
	// "‹ Volver" has no double-tap window: it is tapped as soon as the question is up.
	['‹ Volver', async () => {}],
]

for (const [way, reach] of WAYS_HOME) {
	test(`a servicio card tapped at once after "${way}" is ignored, and answers after the window`, async ({ browser, page }) => {
		await login(page)
		const w = await world(page)
		const { patient, screen: totem } = await kiosk(browser, '/apps/totem/totem')
		try {
			const card = totem.getByRole('button', { name: new RegExp(w.servicio.name) })
			await card.click()
			await reach(totem, page, w)

			const tapped = await totem.evaluate(() => performance.now())
			await tapAt(totem, [choice(totem, way), tapped])
			await expect(totem.getByRole('heading', { name: HOME })).toBeVisible()
			await tapAt(totem, [card, tapped + 499])

			await expect(totem.getByRole('heading', { name: HOME })).toBeVisible()
			await expect(totem.getByText(QUESTION)).toHaveCount(0)

			await tapAt(totem, [card, tapped + 500])

			await expect(totem.getByText(QUESTION)).toBeVisible()
			await expect(totem.locator('.t-band')).toContainText(w.servicio.name)
		} finally {
			await patient.close()
			await w.cleanup()
		}
	})
}

// The "Sin conexión" notice covers the whole totem; under it the screen stays where it was. These tests hold the
// page's clock paused, so the servicios poll and its retry run only when they move it, and the notice clears at one
// exact moment on the page's performance timeline, the one the installed clock also gives every event's time stamp:
// the taps after it carry time stamps measured from that moment.

const NOTICE = 'Sin conexión'

/** A fresh totem with the world's servicio on it, on a paused clock that only the test moves. */
async function pausedTotem(browser, page) {
	await login(page)
	const w = await world(page)
	const { patient, screen: totem } = await kiosk(browser, '/apps/totem/totem')
	await patient.clock.install()
	await totem.reload() // the page's timers now run on the installed clock
	const card = totem.getByRole('button', { name: new RegExp(w.servicio.name) })
	await expect(card).toBeVisible()
	await patient.clock.pauseAt(await totem.evaluate(() => Date.now() + 1000))
	return { w, patient, totem, card }
}

/** Moves the clock on by `ms`, the patient touching the totem (no button) every 20 s, which keeps the question up. */
async function touchingFor(patient, totem, ms) {
	for (let run = 0; run < ms; run += 20_000) {
		await patient.clock.runFor(Math.min(20_000, ms - run))
		await totem.locator('.t-page').dispatchEvent('pointerdown')
	}
}

/** The servicios load again: the poll's retry, at most 30 s after it found the server gone, clears the notice. */
async function noticeClears(patient, totem) {
	await totem.unroute(LIST)
	await touchingFor(patient, totem, 40_000)
	await expect(totem.getByText(NOTICE)).toHaveCount(0)
	return totem.evaluate(() => performance.now())
}

test('Sí tapped as the notice from a failed servicios check clears off the question is ignored; No after the window answers', async ({ browser, page }) => {
	const { w, patient, totem, card } = await pausedTotem(browser, page)
	try {
		await card.click()
		await expect(totem.getByText(QUESTION)).toBeVisible()
		await totem.route(LIST, (route) => route.abort())
		await touchingFor(patient, totem, 60_000) // the regular check, a minute after the page loaded
		await expect(totem.getByText(NOTICE)).toBeVisible()

		const cleared = await noticeClears(patient, totem)
		await expect(totem.getByText(QUESTION)).toBeVisible()
		await tapAt(totem, [choice(totem, 'Sí'), cleared], [choice(totem, 'Sí'), cleared + 499], [choice(totem, 'No'), cleared + 500])

		await expect(totem.locator('.t-ticket')).toContainText(`${w.prefix}-G-001`)
		await expect(totem.locator('.t-ticket')).not.toContainText('Atención preferente')
	} finally {
		await patient.close()
		await w.cleanup()
	}
})

test('No tapped as the notice from a turno taken with no network clears off the question is ignored; Sí after the window answers', async ({ browser, page }) => {
	const { w, patient, totem, card } = await pausedTotem(browser, page)
	try {
		await card.click()
		await patient.clock.runFor(500) // the installed clock also times the taps: past the card's window
		await totem.route(LIST, (route) => route.abort())
		await totem.route(TURNOS, (route) => route.abort())
		await choice(totem, 'No').click()
		await expect(totem.getByText(NOTICE)).toBeVisible()
		await totem.unroute(TURNOS)

		const cleared = await noticeClears(patient, totem)
		await expect(totem.getByText(QUESTION)).toBeVisible()
		await expect(totem.locator('.t-ask .loading-icon')).toHaveCount(0)
		await tapAt(totem, [choice(totem, 'No'), cleared], [choice(totem, 'No'), cleared + 499], [choice(totem, 'Sí'), cleared + 500])

		await expect(totem.locator('.t-ticket')).toContainText(`${w.prefix}-P-001`)
		await expect(totem.locator('.t-ticket')).toContainText('Atención preferente')
	} finally {
		await patient.close()
		await w.cleanup()
	}
})

test('a servicio card tapped as the notice clears off the home screen chooses it', async ({ browser, page }) => {
	const { w, patient, totem, card } = await pausedTotem(browser, page)
	try {
		await totem.route(LIST, (route) => route.abort())
		await patient.clock.runFor(60_000)
		await expect(totem.getByText(NOTICE)).toBeVisible()

		const cleared = await noticeClears(patient, totem)
		await tapAt(totem, [card, cleared])

		await expect(totem.getByText(QUESTION)).toBeVisible()
		await expect(totem.locator('.t-band')).toContainText(w.servicio.name)
	} finally {
		await patient.close()
		await w.cleanup()
	}
})
