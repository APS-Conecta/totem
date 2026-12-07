// SPDX-License-Identifier: AGPL-3.0-or-later
//
// A ticket printed by the server, end to end: a totem is configured with a network printer, a patient takes a
// ticket anonymously, and the bytes arrive at the printer. The printer is e2e/fake-printer.cjs (the `printer`
// service of compose.dev.yaml, started by `make instance-up`); a test reads what it received over HTTP.
//
// The screens that configure a totem and show a failed print are covered by their own component tests; this
// file is about the server path and its guards.

const { test, expect } = require('@playwright/test')
const { call, kiosk, login, takeTurno, world } = require('./helpers')

const PRINTER = process.env.TOTEM_PRINTER_URL || 'http://127.0.0.1:9191'
const ESC_POS_CUT = '\x1D\x56\x42\x03'

async function printerReceived() {
	const answer = await (await fetch(PRINTER + '/')).json()
	return { count: answer.count, text: answer.bytes === null ? null : Buffer.from(answer.bytes, 'base64').toString('latin1') }
}

const forgetTickets = () => fetch(PRINTER + '/reset')

const WHITE = 'rgb(255, 255, 255)'
const BLACK = 'rgb(0, 0, 0)'

/** The colours the browser prints the paper ticket in: the page's background, the paper's, and its text's. */
function paperColours(screen) {
	return screen.evaluate(() => {
		const paper = getComputedStyle(document.querySelector('.paper'))
		return { page: getComputedStyle(document.body).backgroundColor, paper: paper.backgroundColor, text: paper.color }
	})
}

let w
let totems

test.beforeEach(async ({ page }) => {
	await login(page)
	w = await world(page)
	totems = []
	await forgetTickets()
})

test.afterEach(async ({ page }) => {
	for (const totem of totems) {
		await call(page, 'DELETE', `/apps/totem/totems/${totem.id}`).catch(() => {})
	}
	await w.cleanup()
})

/** A totem for this run's unidad, with the fake printer (or another address) as its printer. */
async function totem(page, over = {}) {
	const created = await call(page, 'POST', '/apps/totem/totems', {
		name: `Tótem ${w.prefix}`,
		servicioIds: [w.servicio.id],
		printerHost: 'printer',
		printerPort: 9100,
		...over,
	})
	totems.push(created)
	return created
}

/** The patient: anonymous, taking a ticket at a totem. The body is read before the visitor goes away. */
async function takeTicket(browser, servicioId, preferente, slug) {
	const patient = await browser.newContext({ locale: 'es-CL' })
	try {
		const response = await patient.request.post('/apps/totem/turnos', { data: { servicioId, preferente, totem: slug } })
		return { status: response.status(), body: await response.json() }
	} finally {
		await patient.close()
	}
}

test('a ticket taken at a totem with a printer is printed there, and the answer says so', async ({ page, browser }) => {
	const kiosk = await totem(page)

	const answer = await takeTicket(browser, w.servicio.id, true, kiosk.slug)

	expect(answer.status).toBe(200)
	const issued = answer.body
	expect(issued.printed).toBe(true)
	expect(issued.label).toBe(`${w.prefix}-P-001`)
	await expect.poll(async () => (await printerReceived()).count).toBe(1)
	const { text } = await printerReceived()
	expect(text).toContain(`${w.prefix}-P-001`)
	expect(text).toContain(w.servicio.name)
	expect(text).toContain('ATENCI\xE0N PREFERENTE')
	expect(text.endsWith(ESC_POS_CUT)).toBe(true)
	const saved = (await call(page, 'GET', '/apps/totem/totems')).find((t) => t.id === kiosk.id)
	expect(saved.printerOk).toBe(true)
	expect(saved.printerCheckedAt).toBeGreaterThan(0)
})

test('a general ticket does not say atención preferente', async ({ page, browser }) => {
	const kiosk = await totem(page)

	const issued = (await takeTicket(browser, w.servicio.id, false, kiosk.slug)).body

	expect(issued.label).toBe(`${w.prefix}-G-001`)
	await expect.poll(async () => (await printerReceived()).count).toBe(1)
	expect((await printerReceived()).text).not.toContain('PREFERENTE')
})

test('a printer that does not answer never stops the ticket, and the totem remembers it', async ({ page, browser }) => {
	const kiosk = await totem(page, { printerPort: 9109 }) // nothing listens there

	const answer = await takeTicket(browser, w.servicio.id, false, kiosk.slug)

	expect(answer.status).toBe(200)
	const issued = answer.body
	expect(issued.printed).toBe(false)
	expect(issued.label).toBe(`${w.prefix}-G-001`)
	const saved = (await call(page, 'GET', '/apps/totem/totems')).find((t) => t.id === kiosk.id)
	expect(saved.printerOk).toBe(false)
})

test('a totem without a printer leaves printing to the browser', async ({ page, browser }) => {
	const kiosk = await totem(page, { printerHost: '' })

	const issued = (await takeTicket(browser, w.servicio.id, false, kiosk.slug)).body

	expect(issued.printed).toBeNull()
	expect((await printerReceived()).count).toBe(0)
})

test('the default kiosk prints nothing on the server', async ({ browser }) => {
	const issued = (await takeTicket(browser, w.servicio.id, false, undefined)).body

	expect(issued.printed).toBeNull()
	expect((await printerReceived()).count).toBe(0)
})

test('a totem that lists unidades refuses a ticket for another one', async ({ page, browser }) => {
	const other = await call(page, 'POST', '/apps/totem/servicios', {
		name: `Otra ${w.prefix}`,
		prefix: w.prefix.startsWith('Z') ? 'Y' + w.prefix.slice(1) : 'Z' + w.prefix.slice(1),
		color: '#6b46c1',
		opens: '00:00',
		closes: '23:59',
		dailyQuota: null,
	})
	try {
		const kiosk = await totem(page)

		const answer = await takeTicket(browser, other.id, false, kiosk.slug)

		expect(answer.status).toBe(422)
		expect(answer.body.message).toBe('Este tótem no ofrece esa unidad.')
		expect((await printerReceived()).count).toBe(0)
	} finally {
		await call(page, 'PUT', `/apps/totem/servicios/${other.id}`, { ...other, active: false }).catch(() => {})
	}
})

test('"Probar impresión" prints a sample ticket and reports it', async ({ page }) => {
	const kiosk = await totem(page)

	const result = await call(page, 'POST', `/apps/totem/totems/${kiosk.id}/test-print`)

	expect(result.printed).toBe(true)
	expect(result.totem.printerOk).toBe(true)
	await expect.poll(async () => (await printerReceived()).count).toBe(1)
	expect((await printerReceived()).text).toContain('PRUEBA')
})

test('"Probar impresión" says so when the totem has no network printer', async ({ page }) => {
	const kiosk = await totem(page, { printerHost: '' })

	await expect(call(page, 'POST', `/apps/totem/totems/${kiosk.id}/test-print`)).rejects.toThrow(/impresora de red/)
})

test.describe('where a printer may be', () => {
	for (const [host, why] of [['127.0.0.1', 'loopback'], ['8.8.8.8', 'a public address'], ['169.254.169.254', 'the cloud metadata address']]) {
		test(`refuses ${why} as a printer address`, async ({ page }) => {
			await expect(totem(page, { printerHost: host })).rejects.toThrow(/red de la clínica/)
		})
	}

	test('refuses a port that is not a printer\'s', async ({ page }) => {
		await expect(totem(page, { printerPort: 22 })).rejects.toThrow(/entre 9100 y 9109/)
	})
})

test('a kiosk lists only the unidades its totem offers, and the default one lists them all', async ({ page, browser }) => {
	const kiosk = await totem(page)
	const patient = await browser.newContext({ locale: 'es-CL' })
	try {
		const own = await (await patient.request.get(`/apps/totem/public/servicios?totem=${kiosk.slug}`)).json()
		expect(own.map((s) => s.id)).toEqual([w.servicio.id])

		const all = await (await patient.request.get('/apps/totem/public/servicios')).json()
		expect(all.map((s) => s.id)).toContain(w.servicio.id)

		expect((await patient.request.get('/apps/totem/public/servicios?totem=borrado')).status()).toBe(404)
	} finally {
		await patient.close()
	}
})

test.describe('on the totem screen', () => {
	test('a patient at a totem with a printer takes the ticket, it prints there, and the browser stays out of it', async ({ page, browser }) => {
		const slugged = await totem(page)
		const { patient, screen } = await kiosk(browser, `/apps/totem/totem/${slugged.slug}`)
		try {
			await expect(screen.getByRole('heading', { name: 'Seleccione la unidad a la que acude.' })).toBeVisible()

			await takeTurno(screen, w.servicio.name, 'Sí')

			await expect(screen.locator('.t-ticket')).toContainText(`${w.prefix}-P-001`)
			await expect(screen.locator('.t-ticket')).toContainText('Retire su ticket impreso')
			await expect.poll(async () => (await printerReceived()).count).toBe(1)
			expect((await printerReceived()).text).toContain(`${w.prefix}-P-001`)
			expect(await screen.evaluate(() => window.__prints)).toBe(0)
		} finally {
			await patient.close()
		}
	})

	test('when the printer is down the patient still sees the number and is sent to SOME', async ({ page, browser }) => {
		const broken = await totem(page, { printerPort: 9109 })
		const { patient, screen } = await kiosk(browser, `/apps/totem/totem/${broken.slug}`)
		try {
			await takeTurno(screen, w.servicio.name, 'No')

			const ticket = screen.locator('.t-ticket')
			await expect(ticket).toContainText(`${w.prefix}-G-001`)
			await expect(ticket).toContainText('No se pudo imprimir')
			await expect(ticket).toContainText('Acérquese a SOME.')
			await expect(ticket).not.toContainText('Su turno')
			expect(await screen.evaluate(() => window.__prints)).toBe(0)
		} finally {
			await patient.close()
		}
	})

	test('a totem without a printer, and the default kiosk, print through the browser as always', async ({ page, browser }) => {
		const plain = await totem(page, { printerHost: '' })
		for (const path of [`/apps/totem/totem/${plain.slug}`, '/apps/totem/totem']) {
			const { patient, screen } = await kiosk(browser, path)
			try {
				await takeTurno(screen, w.servicio.name, 'No')

				await expect(screen.locator('.t-ticket')).toContainText('Retire su ticket impreso')
				await expect.poll(() => screen.evaluate(() => window.__prints)).toBe(1)
				expect((await printerReceived()).count).toBe(0)
				// A thermal roll prints black on white whatever the theme, in the browser's light and dark schemes alike.
				for (const colorScheme of ['light', 'dark']) {
					await screen.emulateMedia({ media: 'print', colorScheme })
					expect(await paperColours(screen)).toEqual({ page: WHITE, paper: WHITE, text: BLACK })
				}
			} finally {
				await patient.close()
			}
		}
	})

	test('a totem only shows the unidades it offers', async ({ page, browser }) => {
		const other = await call(page, 'POST', '/apps/totem/servicios', {
			name: `Otra ${w.prefix}`,
			prefix: w.prefix.startsWith('Z') ? 'Y' + w.prefix.slice(1) : 'Z' + w.prefix.slice(1),
			color: '#6b46c1',
			opens: '00:00',
			closes: '23:59',
			dailyQuota: null,
		})
		try {
			const own = await totem(page)
			const { patient, screen } = await kiosk(browser, `/apps/totem/totem/${own.slug}`)
			try {
				await expect(screen.getByRole('button', { name: new RegExp(w.servicio.name) })).toBeVisible()
				await expect(screen.getByRole('button', { name: new RegExp(`Otra ${w.prefix}`) })).toHaveCount(0)
			} finally {
				await patient.close()
			}
		} finally {
			await call(page, 'PUT', `/apps/totem/servicios/${other.id}`, { ...other, active: false }).catch(() => {})
		}
	})
})

test('an admin configures a totem with its printer in the sidebar and prints a test ticket', async ({ page }) => {
	await page.goto('/apps/totem/admin#totems')
	await expect(page.getByRole('heading', { level: 2, name: 'Tótems', exact: true }).first()).toBeVisible()
	const name = `Tótem ${w.prefix}`

	await page.getByRole('button', { name: 'Nuevo tótem' }).click()
	const sidebar = page.getByRole('complementary')
	await sidebar.getByLabel('Nombre').fill(name)
	await sidebar.getByLabel('Dirección de la impresora').fill('printer')
	await sidebar.getByRole('button', { name: 'Guardar tótem' }).click()
	await expect(sidebar.getByText('Guardado.')).toBeVisible()
	totems.push((await call(page, 'GET', '/apps/totem/totems')).find((t) => t.name === name))
	await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('printer')

	await sidebar.getByRole('button', { name: 'Probar impresión' }).click()

	await expect(sidebar.getByText('Ticket de prueba enviado a printer:9100.')).toBeVisible()
	await expect.poll(async () => (await printerReceived()).count).toBe(1)
	expect((await printerReceived()).text).toContain('PRUEBA')
	await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('Imprimió a las')
})

test('a saved address outside the clinic network is refused in the form with its sentence', async ({ page }) => {
	await page.goto('/apps/totem/admin#totems')

	await page.getByRole('button', { name: 'Nuevo tótem' }).click()
	const sidebar = page.getByRole('complementary')
	await sidebar.getByLabel('Nombre').fill(`Tótem ${w.prefix}`)
	await sidebar.getByLabel('Dirección de la impresora').fill('8.8.8.8')
	await sidebar.getByRole('button', { name: 'Guardar tótem' }).click()

	await expect(sidebar.getByRole('alert')).toContainText('La impresora debe estar en la red de la clínica')
})
