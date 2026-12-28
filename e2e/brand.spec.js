// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The kiosk and the display wear the suite's theme: both render on Nextcloud's base layout, so they take their
// colours from Nextcloud's variables, body text from --font-face and headings from the theme's heading font. A
// unidad's colour is data and stays the unidad's. THEME stands in for the suite's theme with values no Nextcloud
// default has, so a colour or font the page sets itself shows up as a mismatch.
//
// The kiosk, its paper and the display also say whose they are: the centre's short name the suite keeps, else the
// instance's name.
//
// Both are light on any device (docs/adr/0006-fluid-screens.md): Nextcloud's dark media theme, which a page of its base
// layout takes from the device, does not reach them. The staff pages follow Nextcloud's theme, which the suite enforces.

const { test, expect } = require('@playwright/test')
const { APP_SCRIPTS, answerQuestion, call, callNew, issue, kiosk, login, onEachView, openDisplay, openQuestion, sidebarOf, takeTurno, world } = require('./helpers')

const THEME = `
	:root, body {
		--color-main-background: rgb(251, 249, 255) !important;
		--color-main-text: rgb(26, 16, 51) !important;
		--color-primary-element: rgb(90, 30, 200) !important;
		--color-primary-element-text: rgb(255, 254, 250) !important;
		--font-face: "Probe Body", sans-serif !important;
	}
	h1, h2, h3 { font-family: "Probe Display", serif; }
`
const MAIN_BACKGROUND = 'rgb(251, 249, 255)'
const MAIN_TEXT = 'rgb(26, 16, 51)'
const PRIMARY = 'rgb(90, 30, 200)'
const PRIMARY_TEXT = 'rgb(255, 254, 250)'
// The world's unidad colour, #0b6e69.
const UNIDAD = 'rgb(11, 110, 105)'

/** The colour a person sees behind the point (x, y) of `page`: the first ancestor with a background of its own. */
function backgroundAt(page, x, y) {
	return page.evaluate(([px, py]) => {
		for (let node = document.elementFromPoint(px, py); node; node = node.parentElement) {
			const colour = getComputedStyle(node).backgroundColor
			if (colour !== 'rgba(0, 0, 0, 0)') {
				return colour
			}
		}
		return null
	}, [x, y])
}

let w
let totem

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
	totem = await call(page, 'POST', '/apps/totem/totems', {
		name: `Tótem ${w.prefix}`,
		servicioIds: [w.servicio.id],
		printerHost: '',
		printerPort: 9100,
	})
})

test.afterEach(async ({ page }) => {
	await call(page, 'DELETE', `/apps/totem/totems/${totem.id}`).catch(() => {})
	await w.cleanup()
})

test('a patient takes a turno at the kiosk in the theme\'s colours and fonts, on the unidad\'s colour', async ({ browser }) => {
	const { patient, screen } = await kiosk(browser, '/apps/totem/totem')
	await screen.addStyleTag({ content: THEME })
	try {
		const heading = screen.getByRole('heading', { name: 'Toca la unidad a la que vienes' })
		const card = screen.getByRole('button', { name: new RegExp(w.servicio.name) })
		await expect(card).toBeVisible()

		expect(await backgroundAt(screen, 5, 5)).toBe(PRIMARY)
		await expect(heading).toHaveCSS('color', PRIMARY_TEXT)
		await expect(heading).toHaveCSS('font-family', /Probe Display/)
		await expect(card).toHaveCSS('font-family', /Probe Body/)
		await expect(card).toHaveCSS('background-color', MAIN_BACKGROUND)
		await expect(card.locator('.name')).toHaveCSS('color', MAIN_TEXT)
		await expect(card.locator('.pre')).toHaveCSS('background-color', UNIDAD)

		await openQuestion(screen, w.servicio.name)
		// The tap's pointer stays where Sí now is: off it, Sí fades to its resting colour, not its hover.
		await screen.mouse.move(0, 0)
		await expect(screen.getByRole('button', { name: 'Sí', exact: true })).toHaveCSS('background-color', PRIMARY)

		await answerQuestion(screen, 'No')
		const ticket = screen.locator('main.t-ticket')
		await expect(ticket).toContainText(`${w.prefix}-G-001`)
		await expect(ticket).toHaveCSS('background-color', UNIDAD)
		await expect(ticket).toHaveCSS('font-family', /Probe Body/)
	} finally {
		await patient.close()
	}
})

// The suite's own setting for the centre's short name, through Nextcloud's settings API.
const ESTABLISHMENT = '/ocs/v2.php/apps/provisioning_api/api/v1/config/apps/aps_suite/establishment_name?format=json'

for (const [where, setting, name] of [
	['in the suite, the centre\'s short name', ' CESFAM Ejemplo ', 'CESFAM Ejemplo'],
	['without the suite, that Nextcloud\'s name', null, 'Nextcloud'],
]) {
	test(`the kiosk, the paper it prints and the display say, ${where}`, async ({ browser, page }) => {
		if (setting !== null) {
			await call(page, 'POST', ESTABLISHMENT, { value: setting })
		}
		try {
			const { patient, screen } = await kiosk(browser, '/apps/totem/totem')
			try {
				const shown = screen.locator('.t-head').getByText(name, { exact: true })
				await expect(shown).toBeVisible()
				expect(await shown.textContent()).toBe(name)

				await takeTurno(screen, w.servicio.name, 'No')
				await expect(screen.locator('.paper .est')).toHaveText(name)

				await screen.goto(`/apps/totem/display/${w.screen.slug}`)
				await expect(screen.locator('.d-top').getByText(name, { exact: true })).toBeVisible()
			} finally {
				await patient.close()
			}
		} finally {
			await call(page, 'DELETE', ESTABLISHMENT)
		}
	})
}

test('the display calls a turno in the theme\'s colours and fonts, on the unidad\'s colour', async ({ browser, page }) => {
	const room = await openDisplay(browser, w)
	await room.addStyleTag({ content: THEME })
	try {
		const label = await callNew(page, w)
		const card = room.getByRole('status')
		await expect(card).toContainText(label, { timeout: 8_000 })

		const viewport = room.viewportSize()
		expect(await backgroundAt(room, viewport.width - 5, 5)).toBe(PRIMARY)
		expect(await backgroundAt(room, viewport.width - 5, viewport.height - 5)).toBe(MAIN_BACKGROUND)
		await expect(room.getByRole('heading', { name: 'Últimos llamados' })).toHaveCSS('font-family', /Probe Display/)
		await expect(card).toHaveCSS('font-family', /Probe Body/)
		await expect(card.locator('.d-unidad')).toHaveCSS('background-color', UNIDAD)
	} finally {
		await room.context().close()
	}
})

/** The colours at a screen's upper and lower left corners, and the one the browser itself paints a page with no background in. */
async function coloursAt(page) {
	const { canvas, texts, height } = await page.evaluate(() => {
		const probe = document.body.appendChild(document.createElement('div'))
		probe.style.backgroundColor = 'Canvas'
		const colours = {
			canvas: getComputedStyle(probe).backgroundColor,
			texts: [5, innerHeight - 5].map((y) => getComputedStyle(document.elementFromPoint(5, y)).color),
			height: innerHeight,
		}
		probe.remove()
		return colours
	})
	return { canvas, texts, top: await backgroundAt(page, 5, 5), bottom: await backgroundAt(page, 5, height - 5) }
}

/** The darkest channel, 0 to 255, of `colour` as the browser paints it. */
function darkest(page, colour) {
	return page.evaluate((css) => {
		const pixel = new OffscreenCanvas(1, 1).getContext('2d')
		pixel.fillStyle = css
		pixel.fillRect(0, 0, 1, 1)
		return Math.min(...pixel.getImageData(0, 0, 1, 1).data)
	}, colour)
}

/** What a device set to `colorScheme` shows at `path`: `before` the app's script runs and `after` the app has mounted. */
async function look(browser, path, colorScheme) {
	const device = await browser.newContext({ colorScheme })
	try {
		const page = await device.newPage()
		let release
		const held = new Promise((resolve) => {
			release = resolve
		})
		await page.route(APP_SCRIPTS, async (route) => {
			await held
			await route.continue()
		})
		await page.goto(path, { waitUntil: 'commit' })
		const mount = page.locator('#totem-totem, #totem-display')
		await expect(mount).toBeAttached()
		await page.waitForFunction(() => [...document.querySelectorAll('link[rel=stylesheet]')].every((link) => link.sheet))
		await expect(mount.locator('> .aps-startup').getByRole('status')).toBeVisible()
		const before = await coloursAt(page)

		release()
		await expect(page.locator('.t-head, .d-top')).toBeVisible()
		await expect(page.locator('#header, body > header, body > footer, nav')).toHaveCount(0)
		return { before, after: await coloursAt(page) }
	} finally {
		await device.close()
	}
}

const WHITE = 'rgb(255, 255, 255)'

// Each is the theme's colour at the top, its header, and near white at the bottom.
for (const [name, path] of [
	['the default kiosk', () => '/apps/totem/totem'],
	['a kiosk with an address', () => `/apps/totem/totem/${totem.slug}`],
	['the display', () => `/apps/totem/display/${w.screen.slug}`],
]) {
	test(`${name} is as light on a device in dark mode as on one in light mode`, async ({ browser, page }) => {
		const dark = await look(browser, path(), 'dark')
		expect(dark.after.canvas).toBe(WHITE)
		expect(await darkest(page, dark.after.bottom)).toBeGreaterThanOrEqual(240)
		expect(dark.before).toMatchObject({ canvas: WHITE, top: WHITE, bottom: WHITE })

		expect(dark).toEqual(await look(browser, path(), 'light'))
	})
}

/** What changes colour on the staff page when a browser set to dark is set to light: its elements, and the browser's own background there. */
async function changedByTheDevice(page) {
	const elements = await page.evaluateHandle(() => {
		const probe = document.querySelector('.totem-staff').appendChild(document.createElement('div'))
		probe.className = 'probe'
		probe.style.backgroundColor = 'Canvas'
		return [document.body, ...document.body.querySelectorAll('*')]
	})
	const colours = () => elements.evaluate((all) => all.map((element) => {
		const { color, backgroundColor, backgroundImage, borderTopColor, borderBottomColor, outlineColor, boxShadow, fill } = getComputedStyle(element)
		return [`${element.tagName}.${element.className}`, [color, backgroundColor, backgroundImage, borderTopColor, borderBottomColor, outlineColor, boxShadow.replace(/-?[\d.]+px/g, ''), fill].join(' ')]
	}))
	const dark = await colours()
	await page.emulateMedia({ colorScheme: 'light' })
	const light = await colours()
	await page.emulateMedia({ colorScheme: 'dark' })
	// The colours alone: an editor that slides in changes its class between the two.
	return dark.filter(([, colour], i) => colour !== light[i][1]).map(([name, colour]) => `${name}: ${colour}`)
}

test('the staff pages have the same colours in a browser set to dark, where Nextcloud enforces the light theme as the suite does', async ({ page }) => {
	await issue(page, w, true)
	await page.emulateMedia({ colorScheme: 'dark' })
	// e2e/enforce-theme.php: Nextcloud's own `enforce_theme`, for this browser's requests alone.
	await page.setExtraHTTPHeaders({ 'X-Enforce-Theme': 'light' })
	await onEachView(page, w, async (view) => {
		if (page.url().includes('/admin')) {
			await expect(sidebarOf(page).locator('.totem-form')).toBeVisible()
		}
		expect(await changedByTheDevice(page), view).toEqual([])
	})

	await page.setExtraHTTPHeaders({})
	await page.reload()
	await expect(page.locator('.totem-box__work')).toBeVisible()
	expect(await changedByTheDevice(page), 'without it, the page follows the device').toContainEqual(expect.stringMatching(/^MAIN/))
})
