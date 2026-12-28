// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The address of a Tótem that does not exist (#298): the Tótem says so, tells it from a lost connection each time it
// asks, and works by itself once somebody creates it. The lost connection is the page's own requests failing
// (page.route); how the notice fills the screen is in responsive.spec.js, and the app switched off in app-off.spec.js.

const { test, expect } = require('@playwright/test')
const { LIST, call, kiosk, login, world } = require('./helpers')

const MISSING = ['Este tótem no existe', 'Acércate a SOME.', 'Revisa la dirección en Tótem, Tótems.']
const OFFLINE = ['Sin conexión', 'Acércate a SOME.', 'Reintentando…']

for (const deleted of ['before its page opens', 'while its page is open']) {
	test(`a Tótem deleted ${deleted} says that it does not exist, until it is created`, async ({ browser, page }) => {
		await login(page)
		const w = await world(page)
		const create = () => call(page, 'POST', '/apps/totem/totems', { name: `Tótem ${w.prefix}`, servicioIds: [w.servicio.id], printerHost: '', printerPort: 9100 })
		let totem = await create()
		const remove = async () => {
			await call(page, 'DELETE', `/apps/totem/totems/${totem.id}`)
			totem = null
		}
		const address = `/apps/totem/totem/${totem.slug}`
		try {
			if (deleted === 'before its page opens') {
				await remove()
			}
			const { patient, screen } = await kiosk(browser, address)
			await patient.clock.install()
			await screen.reload() // the page's timers now run on the installed clock
			const notice = screen.getByRole('alert').locator('h2, p')
			const card = screen.getByRole('button', { name: new RegExp(w.servicio.name) })
			/** The Tótem asks for its unidades again: a minute covers its longest wait. */
			const askAgain = () => patient.clock.fastForward(60_000)
			if (totem) {
				await expect(card).toBeVisible()
				await remove()
				await askAgain()
			}
			await expect(notice).toHaveText(MISSING)

			await screen.route(LIST, (route) => route.abort())
			await askAgain()
			await expect(notice).toHaveText(OFFLINE)
			await screen.unroute(LIST)
			await askAgain()
			await expect(notice).toHaveText(MISSING)

			totem = await create()
			expect(address).toContain(totem.slug)
			await askAgain()
			await expect(card).toBeVisible()
			await expect(notice).toHaveCount(0)
		} finally {
			if (totem) {
				await remove()
			}
			await w.cleanup()
		}
	})
}
