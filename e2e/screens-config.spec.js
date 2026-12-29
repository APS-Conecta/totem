// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// «Pantallas» and «Tótems»: each tile holds a small view of the real screen, drawn by the component of the real page
// from the same data. The view cannot be touched, sounds nothing, prints nothing and takes no turno, and it asks the
// server no more often than the real page, only while its section is open in a tab in view.

const { test, expect } = require('@playwright/test')
const { FEED, LIST, LONG_WORD, TURNOS, call, callNew, chimes, countChimes, countPrints, inOneAnswer, issue, kiosk, login, nextPrefix, openDisplay, sidebarOf, textInside, tileOf, world } = require('./helpers')

const screenOf = (page, name) => tileOf(page, name).locator('.totem-live__screen')

/** Each text on a display that its feed decides, and the centre's name. */
const displayTexts = (screen) => screen.locator('.d-centre, .d-now, .d-list, .d-idle').allTextContents()
/** Each text on a Tótem's home screen but its clock. */
const homeTexts = (screen) => screen.locator('.t-head p > span, .t-head h1, .t-card, .t-pager').allTextContents()

/** Which of the cards and the pager of the Tótem's home screen on `screen` do not stand whole in it. */
function outside(screen) {
	return screen.evaluate((element) => {
		const { left, top, right, bottom } = element.getBoundingClientRect()
		return [...element.querySelectorAll('.t-card, .t-pager')].filter((part) => {
			const box = part.getBoundingClientRect()
			return box.left < left || box.top < top || box.right > right || box.bottom > bottom
		}).map((part) => part.textContent)
	})
}

/** Every request of `page` to `address` from now on. */
function countRequests(page, address) {
	const asked = []
	page.on('request', (request) => {
		if (address.test(request.url())) {
			asked.push(request.url())
		}
	})
	return asked
}

/** What a screen reader finds on `page`: the name of everything in Chrome's own accessibility tree. */
async function heard(page) {
	const chrome = await page.context().newCDPSession(page)
	const { nodes } = await chrome.send('Accessibility.getFullAXTree')
	return nodes.filter(({ ignored }) => !ignored).map(({ name }) => name?.value ?? '').join('\n')
}

test.describe('with a pantalla and a tótem of its own', () => {
	let w
	let totem
	const unidades = []

	const openSection = (page, section) => page.goto(`/apps/totem/admin#${section}`)
	const newUnidad = async (page, name) => {
		const prefix = nextPrefix()
		const unidad = await call(page, 'POST', '/apps/totem/servicios', { name: name ?? `Unidad ${prefix}`, prefix, color: '#1f5fbf', opens: '00:00', closes: '23:59', dailyQuota: null })
		unidades.push(unidad)
		return unidad
	}
	const newTotem = async (page, servicioIds) => {
		totem = await call(page, 'POST', '/apps/totem/totems', { name: `Tótem ${w.prefix}`, servicioIds, printerHost: '', printerPort: 9100 })
	}

	test.beforeEach(async ({ page }) => {
		await login(page)
		w = await world(page, { pantalla: { volume: 100, voice: 'off' } })
	})

	test.afterEach(async ({ page }) => {
		if (totem) {
			await call(page, 'DELETE', `/apps/totem/totems/${totem.id}`)
			totem = null
		}
		for (const unidad of unidades.splice(0)) {
			await call(page, 'PUT', `/apps/totem/servicios/${unidad.id}`, { ...unidad, active: false })
		}
		await w.cleanup()
	})

	test('a pantalla\'s small view shows the same call as its page, which alone sounds', async ({ browser, page }) => {
		await countChimes(page)
		await callNew(page, w)
		const room = await openDisplay(browser, w)
		try {
			await openSection(page, 'pantallas')
			const view = screenOf(page, w.screen.name)
			await expect(view.locator('.d-now')).toBeVisible()
			await expect(room.locator('.d-now')).toBeVisible()
			expect(await displayTexts(view)).toEqual(await displayTexts(room))

			const label = await callNew(page, w, true)
			await expect(view.locator('.d-now')).toContainText(label, { timeout: 15_000 })
			await expect(room.locator('.d-now')).toContainText(label)
			expect(await displayTexts(view)).toEqual(await displayTexts(room))

			await expect.poll(() => chimes(room)).toBe(1)
			// This page may sound: a person has pressed a key and a button on it.
			await page.getByRole('heading', { level: 2, name: 'Pantallas', exact: true }).click()
			const next = await callNew(page, w)
			await expect(view.locator('.d-now')).toContainText(next, { timeout: 15_000 })
			await expect.poll(() => chimes(room)).toBe(2)
			expect(await chimes(page)).toBe(0)

			// Of two that arrive together the small view shows the last at once, where its page has one wait.
			const [first, last] = await inOneAnswer(room, async () => [await callNew(page, w), await callNew(page, w)])
			await expect(room.locator('.d-now')).toContainText(first, { timeout: 8_000 })
			await expect(room.locator('.d-next .d-label')).toHaveText([last])
			await expect(view.locator('.d-now')).toContainText(last, { timeout: 15_000 })
			await expect(view.locator('.d-next')).toHaveCount(0)
		} finally {
			await room.context().close()
		}
	})

	for (const [offers, more, pager] of [['one unidad', 0, 0], ['seven unidades', 6, 1]]) {
		test(`a tótem's small view shows the same unidades as its page, with ${offers}`, async ({ browser, page }) => {
			for (let i = 0; i < more; i++) {
				await newUnidad(page)
			}
			await newTotem(page, [w.servicio.id, ...unidades.map(({ id }) => id)])
			await issue(page, w, false)
			const { patient, screen } = await kiosk(browser, `/apps/totem/totem/${totem.slug}`)
			try {
				await openSection(page, 'totems')
				const view = screenOf(page, totem.name)
				await expect(view.locator('.t-card')).toHaveCount(more ? 6 : 1)
				await expect(view.locator('.t-pager')).toHaveCount(pager)
				await expect(screen.locator('.t-card')).toHaveCount(more ? 6 : 1)

				const shown = await homeTexts(view)
				expect(shown).toEqual(await homeTexts(screen))
				expect(shown.join()).toContain('1 en espera')
				expect(await outside(view)).toEqual([])
			} finally {
				await patient.close()
			}
		})
	}

	test('nobody can touch, tab to or hear a tótem\'s small view: it takes no turno and prints nothing', async ({ page }) => {
		await newTotem(page, [w.servicio.id])
		await countPrints(page)
		await openSection(page, 'totems')
		const card = screenOf(page, totem.name).locator('.t-card')
		await expect(card).toContainText(w.servicio.name)
		const taken = countRequests(page, TURNOS)

		await card.scrollIntoViewIfNeeded()
		const box = await card.boundingBox()
		await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
		expect(await card.evaluate((element) => {
			element.focus()
			return element === document.activeElement
		})).toBe(false)
		await page.keyboard.press('Enter')

		// Its answer is newer than anything the click could have asked for.
		await call(page, 'GET', '/apps/totem/totems')
		await expect(screenOf(page, totem.name)).toContainText('Toca la unidad a la que vienes')
		expect(taken).toEqual([])
		expect(await page.evaluate(() => window.__prints)).toBe(0)

		const names = await heard(page)
		expect(names).toContain(`Editar ${totem.name}`)
		expect(names).not.toContain('Toca la unidad a la que vienes')
	})

	test('a pantalla\'s small view is out of what a screen reader finds', async ({ page }) => {
		const label = await callNew(page, w)
		await openSection(page, 'pantallas')
		await expect(screenOf(page, w.screen.name)).toContainText(label)

		const names = await heard(page)
		expect(names).toContain(`Editar ${w.screen.name}`)
		expect(names).not.toContain(label)
	})

	test('a tile names its address, opens it and copies it', async ({ page, context }) => {
		await context.grantPermissions(['clipboard-read', 'clipboard-write'])
		await newTotem(page, [])
		for (const [section, name, path] of [['pantallas', w.screen.name, `/display/${w.screen.slug}`], ['totems', totem.name, `/totem/${totem.slug}`]]) {
			await openSection(page, section)
			await page.reload()
			const tile = tileOf(page, name)

			const [opened] = await Promise.all([context.waitForEvent('page'), tile.getByRole('link', { name: `Abrir ${name}` }).click()])
			await opened.waitForURL(new RegExp(`${path}$`))
			const address = opened.url()
			await opened.close()
			await expect(tile.locator('code')).toHaveText(address)

			await page.bringToFront()
			await tile.getByRole('button', { name: 'Copiar dirección' }).click()
			await expect(tile.getByRole('button', { name: 'Copiado' })).toBeVisible()
			expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address)
		}
	})

	test('without https the browser refuses the copy: the tile says so and one click selects the address', async ({ page }) => {
		await openSection(page, 'pantallas')
		// What a page on such an address finds.
		await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
		const tile = tileOf(page, w.screen.name)

		await tile.getByRole('button', { name: 'Copiar dirección' }).click()

		await expect(tile.getByRole('button', { name: 'No se pudo copiar' })).toBeVisible()
		await tile.locator('code').click()
		expect(await page.evaluate(() => String(getSelection()))).toBe(await tile.locator('code').textContent())
	})

	for (const [width, height] of [[1366, 768], [360, 740]]) {
		test(`at ${width}×${height} the longest name of a unidad wraps in the tiles and in the editor's list, and «Guardar tótem» stays in view`, async ({ page }) => {
			await page.setViewportSize({ width, height })
			const long = await newUnidad(page, w.prefix + LONG_WORD.slice(4))
			await call(page, 'PUT', `/apps/totem/pantallas/${w.screen.id}`, { ...w.screen, servicioIds: [long.id] })
			await newTotem(page, [long.id])

			for (const [section, name] of [['pantallas', w.screen.name], ['totems', totem.name]]) {
				await openSection(page, section)
				await page.reload()
				const tile = tileOf(page, name)
				const fact = tile.locator('dd', { hasText: long.name })
				await expect(fact).toBeVisible()
				expect(await textInside(fact, tile), section).toBe(true)
				expect(await page.locator('.totem-pane').evaluate((pane) => pane.scrollWidth - pane.clientWidth), section).toBe(0)

				await tile.getByRole('button', { name: `Editar ${name}` }).click()
				const choice = sidebarOf(page).locator('fieldset').getByText(long.name)
				await expect(choice).toBeVisible()
				expect(await textInside(choice, sidebarOf(page).locator('fieldset')), section).toBe(true)
				expect(await sidebarOf(page).evaluate((sidebar) => sidebar.scrollWidth - sidebar.clientWidth), section).toBe(0)
			}

			const save = sidebarOf(page).getByRole('button', { name: 'Guardar tótem' })
			for (const toEnd of [false, true]) {
				const hidden = await sidebarOf(page).evaluate((sidebar, end) => {
					sidebar.scrollTop = end ? sidebar.scrollHeight : 0
					return sidebar.scrollHeight - sidebar.clientHeight
				}, toEnd)
				expect(hidden, 'the editor scrolls').toBeGreaterThan(0)
				await expect(save).toBeInViewport({ ratio: 1 })
			}
		})
	}

	test('the small views are light on a device in dark mode, and leave the staff page\'s print alone', async ({ browser, page }) => {
		await newTotem(page, [w.servicio.id])
		const colourOf = (screen) => screen.evaluate((element) => getComputedStyle(element).backgroundColor)
		const room = await openDisplay(browser, w)
		const { patient, screen } = await kiosk(browser, `/apps/totem/totem/${totem.slug}`)
		try {
			await page.emulateMedia({ colorScheme: 'dark' })
			for (const [section, name, drawn, real] of [['pantallas', w.screen.name, '.d-screen', room], ['totems', totem.name, '.screen.totem', screen]]) {
				await openSection(page, section)
				await page.reload()
				const view = screenOf(page, name).locator(drawn)
				await expect(view).toBeVisible()
				expect(await colourOf(page.locator('body')), 'the staff page is dark').not.toBe(await colourOf(real.locator('body')))
				expect(await colourOf(view), section).toBe(await colourOf(real.locator(drawn)))
			}
			expect(await page.evaluate(() => [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).filter((rule) => rule instanceof CSSPageRule).length)).toBe(0)
		} finally {
			await patient.close()
			await room.context().close()
		}
	})
})

test.describe('how often the small views ask', () => {
	const SECONDS = 1000
	/** `n` stand-ins, more of them than the instance has. */
	const records = (n, extra) => Array.from({ length: n }, (_, i) => ({ id: i + 1, slug: `lugar-${i + 1}`, name: `Lugar ${i + 1}`, servicioIds: [], ...extra }))

	// What each section reads, how often, and how many requests that is with `n` tiles. The answer number k says k.
	const SECTIONS = {
		pantallas: {
			list: /\/apps\/totem\/pantallas$/,
			extra: { volume: 100, voice: 'mujer' },
			address: FEED,
			every: 10 * SECONDS,
			perAsk: (n) => n,
			answer: (k) => ({ pantalla: { name: 'Lugar', volume: 100, voice: 'mujer' }, day: '2026-12-26', cursor: k, llamados: [{ id: k, label: `FAR-G-${k}`, spoken: '', servicio: 'Farmacia', color: '#1f5fbf', preferente: false, box: 'Ventanilla 1', boxServicio: null, calledAt: k }] }),
			shows: (view, k) => expect(view.locator('.d-number')).toHaveText(`FAR-G-${k}`),
		},
		totems: {
			list: /\/apps\/totem\/totems$/,
			extra: { printerHost: null, printerPort: 9100, printerOk: null, printerCheckedAt: null },
			address: LIST,
			every: 60 * SECONDS,
			perAsk: () => 1,
			answer: (k) => [{ id: 1, name: 'Farmacia', prefix: 'FAR', color: '#1f5fbf', opens: '00:00', closes: '23:59', isOpen: true, waiting: k }],
			shows: (view, k) => expect(view.locator('.facts')).toContainText(`${k} en espera`),
		},
	}

	for (const [section, { list, extra, address, every, perAsk, answer, shows }] of Object.entries(SECTIONS)) {
		for (const n of [1, 3, 9]) {
			test(`${section}: ${perAsk(n) * 60 * SECONDS / every} requests a minute with ${n} of them, none in a hidden tab or a closed section`, async ({ page }) => {
				await login(page)
				await page.route(list, (route) => route.fulfill({ json: records(n, extra) }))
				const asked = []
				await page.route(address, (route) => {
					asked.push(route.request().url())
					return route.fulfill({ json: answer(asked.filter((url) => new URL(url).pathname === new URL(route.request().url()).pathname).length) })
				})
				await page.clock.install()
				await page.goto(`/apps/totem/admin#${section}`)
				/** Every tile has drawn the answer number `k` of its own address, so the next wait has begun. */
				const allShow = async (k) => {
					for (let i = 1; i <= n; i++) {
						await shows(screenOf(page, `Lugar ${i}`), k)
					}
				}
				const hide = (hidden) => page.evaluate((value) => {
					Object.defineProperty(document, 'hidden', { value, configurable: true })
					document.dispatchEvent(new Event('visibilitychange'))
				}, hidden)
				await allShow(1)
				// The first wait ends somewhere inside this one. The tab is hidden meanwhile, so that every tile asks when
				// the clock stands still: an answer that came while it runs would start the next wait too early.
				await hide(true)
				await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
				await page.clock.runFor(every)
				await hide(false)
				await allShow(2)

				asked.length = 0
				const times = 60 * SECONDS / every
				for (let k = 1; k <= times; k++) {
					await page.clock.runFor(every - 1 * SECONDS)
					expect(asked).toHaveLength(perAsk(n) * (k - 1))
					await page.clock.runFor(1 * SECONDS)
					await expect.poll(() => asked.length).toBe(perAsk(n) * k)
					await allShow(k)
				}

				asked.length = 0
				await hide(true)
				await page.clock.runFor(3 * 60 * SECONDS)
				expect(asked).toEqual([])
				await hide(false)
				await expect.poll(() => asked.length).toBe(perAsk(n))
				await allShow(1)

				await page.getByRole('navigation', { name: 'Tótem' }).getByRole('link', { name: 'Estadísticas' }).click()
				await expect(page.locator('.totem-live')).toHaveCount(0)
				await page.clock.runFor(3 * 60 * SECONDS)
				expect(asked).toHaveLength(perAsk(n))
			})
		}
	}
})
