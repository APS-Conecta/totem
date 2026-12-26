// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The screens must adapt (docs/adr/0006): nobody knows what screen a clinic will have. For each
// screen size and each state of the totem and the display, no text may leave the screen, no text
// may be wider than its box, and no list row may overflow. Includes a stress case at the layouts'
// design limits: a 4-letter prefix of the widest letter, a 28-character servicio and a 13-character box.
// Each ticket and current turno is audited both general (WWWW-G-nnn, the widest label) and preferente
// (with its chip).

const { test, expect } = require('@playwright/test')
const { LIST, answerQuestion, call, callNew, callNext, freeServicio, issue, login, openQuestion, world } = require('./helpers')

const TOTEM_SIZES = [[1080, 1920], [720, 1280], [768, 1024], [1920, 1080], [1366, 768], [1024, 1024], [3840, 2160], [1280, 800], [800, 1280]]
const DISPLAY_SIZES = [[1920, 1080], [1366, 768], [1024, 768], [2560, 1080], [1080, 1920], [800, 480], [3840, 2160]]
// Four of the widest letter.
const PREFIX = 'WWWW'
// 13 of the 14 characters a box name may hold.
const BOX = 'Ventanilla 12'

/** One design pixel of a totem this size: upright it is drawn at 1080x1920, across at 1920x1080. */
const designPixel = (width, height) => (width > height ? Math.min(width / 1920, height / 1080) : Math.min(width / 1080, height / 1920))

/** Problems on the current page, as short strings: empty means the layout holds. `k` is a totem's design pixel. */
function audit(k) {
	const bad = []
	const W = window.innerWidth
	const H = window.innerHeight
	for (const el of document.body.querySelectorAll('*')) {
		if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
			continue
		}
		const style = getComputedStyle(el)
		if (style.display === 'none' || style.visibility === 'hidden') {
			continue
		}
		const r = el.getBoundingClientRect()
		if (r.width === 0 || r.height === 0) {
			continue
		}
		// the print-only ticket is not on the screen
		if (el.closest('.paper, [hidden]')) {
			continue
		}
		const label = (el.className || el.tagName) + ':' + el.textContent.trim().slice(0, 16)
		if (r.left < -1.5 || r.top < -1.5 || r.right > W + 1.5 || r.bottom > H + 1.5) {
			bad.push('outside ' + label)
		}
		if (el.scrollWidth > el.clientWidth + 2 && style.overflowX === 'visible' && el.clientWidth > 0) {
			bad.push('wider ' + label)
		}
	}
	for (const row of document.querySelectorAll('.d-list')) {
		const box = row.getBoundingClientRect()
		for (const child of row.children) {
			if (child.getBoundingClientRect().bottom > box.bottom + 1) {
				bad.push('list overflow')
			}
		}
	}
	// A footer is a strip at the bottom: nothing else may sit under it.
	for (const foot of document.querySelectorAll('.d-foot')) {
		const f = foot.getBoundingClientRect()
		for (const other of document.querySelectorAll('.d-now, .d-list')) {
			if (foot.contains(other)) {
				continue
			}
			const o = other.getBoundingClientRect()
			if (o.bottom > f.top + 1.5 && o.top < f.bottom - 1.5 && o.right > f.left && o.left < f.right) {
				bad.push('overlaps footer: ' + other.className.toString().slice(0, 20))
			}
		}
	}
	for (const button of document.querySelectorAll('button, [role=button]')) {
		if (button.scrollHeight > button.clientHeight + 2) {
			bad.push('clipped ' + button.textContent.trim().slice(0, 16))
		}
		if (k && button.getBoundingClientRect().height < 96 * k - 0.5) {
			bad.push('too low to touch ' + button.textContent.trim().slice(0, 16))
		}
	}
	return [...new Set(bad)]
}

/**
 * How many rows the cards of a page take, and the largest size of a name, in design pixels, by how many share the page:
 * upright, then across (docs/mockups/redesign.html).
 */
const UPRIGHT = { 1: [1, 130], 2: [2, 90], 3: [3, 90], 4: [4, 74], 5: [5, 70], 6: [6, 66] }
const ACROSS = { 1: [1, 140], 2: [1, 110], 3: [1, 88], 4: [2, 72], 5: [2, 54], 6: [2, 54] }

const NAMES = ['Atención Odontológica WMWMWM', 'SOME', 'Farmacia', 'Toma de Muestras', 'Vacunatorio', 'Sector Azul', 'Sector Verde', 'Sector Rojo', 'Sector Amarillo']

/** The first `n` of nine unidades: the longest name with the widest prefix, a long queue, and one closed. */
function unidades(n) {
	return NAMES.slice(0, n).map((name, i) => ({
		id: i + 1,
		name,
		prefix: i === 0 ? PREFIX : `U0${i}`,
		color: ['#1b7f4b', '#f2c230', '#1f5fbf'][i % 3],
		opens: '08:00',
		closes: '20:00',
		isOpen: i !== 2,
		waiting: [128, 0, 1][i % 3],
	}))
}

/** How the cards share the home screen, and each name whose size is not the largest that fits it, up to `largest`. */
function share([k, largest]) {
	const box = (el) => el.getBoundingClientRect()
	const cards = [...document.querySelectorAll('.t-card')]
	const top = Math.min(...cards.map((card) => box(card).top))
	const bottom = Math.max(...cards.map((card) => box(card).bottom))
	const left = Math.min(...cards.map((card) => box(card).left))
	const right = Math.max(...cards.map((card) => box(card).right))
	const pager = document.querySelector('.t-pager')
	const covered = cards.reduce((sum, card) => sum + box(card).width * box(card).height, 0) / ((right - left) * (bottom - top))
	return {
		rows: new Set(cards.map((card) => Math.round(box(card).top))).size,
		// Design pixels between the cards and the header, the pager or the lower edge, and each side.
		margins: [top - box(document.querySelector('.t-head')).bottom, (pager ? box(pager).top : innerHeight) - bottom, left, innerWidth - right].map((gap) => Math.round(gap / k)),
		covered,
		thin: cards.filter((card) => Number(getComputedStyle(card.querySelector('.name')).fontWeight) < 700).map((card) => card.textContent),
		wrong: cards.flatMap((card) => {
			const name = card.querySelector('.name')
			const text = name.parentElement
			const room = text.parentElement
			const size = Math.round(parseFloat(getComputedStyle(name).fontSize) / k)
			const fitsAt = (n) => {
				name.style.fontSize = `${n * k}px`
				const fits = name.scrollWidth <= name.clientWidth && box(text).height <= box(room).height + 0.5
				name.style.fontSize = ''
				return fits
			}
			return fitsAt(size) && (size === largest || (size < largest && !fitsAt(size + 1.5))) ? [] : [`${name.textContent} at ${size}`]
		}),
	}
}

test.describe('screens adapt to any size', () => {
	test.setTimeout(240_000)
	let page
	let w

	test.beforeAll(async ({ browser }) => {
		page = await (await browser.newContext({ locale: 'es-CL' })).newPage()
		await login(page)
		await freeServicio(page, { prefix: PREFIX })
		// 28 characters, the longest a servicio name may be.
		w = await world(page, { servicioName: (run) => 'Atención Odontológica ' + run.slice(-6), boxName: BOX, prefix: PREFIX })
		// A few calls so the display has a list; each display test calls its own current turno.
		for (let i = 0; i < 4; i++) {
			await callNew(page, w, i % 2 === 0)
			await call(page, 'POST', `/apps/totem/console/${w.box.id}/start`)
			await call(page, 'POST', `/apps/totem/console/${w.box.id}/finish`)
		}
	})
	test.afterAll(async () => {
		await w?.cleanup()
	})

	/** Issues a turno of the given kind and serves the box until one of that kind is its called turno; returns its label. */
	async function callKind(preferente) {
		await issue(page, w, preferente)
		const boxUrl = `/apps/totem/console/${w.box.id}`
		for (;;) {
			// The totem tests leave turnos of both kinds waiting, and the 2:1 rule picks among them.
			const { current } = await call(page, 'GET', `${boxUrl}/state`)
			if (current?.estado === 'called' && current.preferente === preferente) {
				return current.label
			}
			if (current?.estado === 'called') {
				await call(page, 'POST', `${boxUrl}/start`)
			}
			if (current) {
				await call(page, 'POST', `${boxUrl}/finish`)
			}
			await callNext(page, w, preferente)
		}
	}

	for (const [name, preferente, callOne] of [
		['callKind, general', false, () => callKind(false)],
		['callKind, preferente', true, () => callKind(true)],
		['callNew', false, () => callNew(page, w)],
	]) {
		test(`${name}: calls a turno when the Día changes between issuing and calling`, async () => {
			// The first turno never reaches the queue, as one whose Día has ended: the server itself refuses the call.
			await page.route('**/apps/totem/turnos', (route) => route.fulfill({ json: {} }), { times: 1 })
			const refused = page.waitForResponse((response) => response.url().endsWith('/call') && response.status() === 422)
			const [label] = await Promise.all([callOne(), refused])
			const { current } = await call(page, 'GET', `/apps/totem/console/${w.box.id}/state`)
			expect(current).toMatchObject({ label, preferente, estado: 'called' })
		})
	}

	test('callNew: any other refusal of the call fails the test, with no second turno', async () => {
		const boxUrl = `/apps/totem/console/${w.box.id}`
		await callNew(page, w)
		await call(page, 'POST', `${boxUrl}/start`)
		await expect(callNew(page, w)).rejects.toThrow('Finaliza la atención del turno actual')
		expect((await call(page, 'GET', `${boxUrl}/state`)).waiting).toHaveLength(1)
	})

	for (const [width, height] of TOTEM_SIZES) {
		test(`totem at ${width}x${height}: home, question and ticket`, async ({ browser }) => {
			const k = designPixel(width, height)
			const patient = await (await browser.newContext({ locale: 'es-CL', viewport: { width, height } })).newPage()
			await patient.addInitScript(() => {
				window.print = () => {}
			})
			const card = patient.getByRole('button', { name: new RegExp(w.servicio.name) })
			// No gives a general ticket (the widest number), Sí a preferente one (with its chip).
			for (const answer of ['No', 'Sí']) {
				await patient.goto('/apps/totem/totem')
				await expect(card).toBeVisible()
				expect(await patient.evaluate(audit, k), 'home').toEqual([])

				await openQuestion(patient, w.servicio.name)
				await expect(patient.getByRole('button', { name: answer, exact: true })).toBeVisible()
				expect(await patient.evaluate(audit, k), 'question').toEqual([])

				await answerQuestion(patient, answer)
				await expect(patient.getByText('Tu turno')).toBeVisible()
				expect(await patient.evaluate(audit, k), `ticket after ${answer}`).toEqual([])
			}
		})
	}

	for (const [width, height] of TOTEM_SIZES) {
		test(`totem at ${width}x${height}: the cards of one to nine unidades fill the home screen`, async ({ browser }) => {
			const k = designPixel(width, height)
			const context = await browser.newContext({ locale: 'es-CL', viewport: { width, height } })
			const patient = await context.newPage()
			let listed
			await patient.route(LIST, (route) => route.fulfill({ json: unidades(listed) }))
			for (listed of [1, 2, 3, 4, 5, 6, 9]) {
				const onPage = Math.min(listed, 6)
				const [rows, largest] = (width > height ? ACROSS : UPRIGHT)[onPage]
				await patient.goto('/apps/totem/totem')
				await expect(patient.locator('.t-card')).toHaveCount(onPage)
				await expect(patient.getByText('Página 1 de 2')).toHaveCount(listed > 6 ? 1 : 0)
				expect(await patient.evaluate(audit, k), `${listed} unidades`).toEqual([])

				const { margins, covered, ...rest } = await patient.evaluate(share, [k, largest])
				expect(rest, `${listed} unidades`).toEqual({ rows, thin: [], wrong: [] })
				expect(Math.min(...margins), `${listed} unidades`).toBeGreaterThan(0)
				expect(Math.max(...margins), `${listed} unidades`).toBeLessThanOrEqual(60)
				expect(covered, `${listed} unidades`).toBeGreaterThan(0.85)
			}
			await context.close()
		})
	}

	test('a name takes the size that fits its font once the font arrives', async ({ browser }) => {
		const context = await browser.newContext({ locale: 'es-CL', viewport: { width: 1920, height: 1080 } })
		const patient = await context.newPage()
		let release
		const held = new Promise((resolve) => {
			release = resolve
		})
		await patient.route(LIST, (route) => route.fulfill({ json: unidades(6) }))
		// The totem's font is a wide one that arrives after the cards.
		await patient.route('**/NotoSans-Bold-latin.woff2?late', async (route) => {
			await held
			await route.continue()
		})
		await patient.addInitScript(() => {
			document.addEventListener('DOMContentLoaded', () => {
				document.head.append(Object.assign(document.createElement('style'), {
					textContent: '@font-face { font-family: Late; src: url(/core/fonts/NotoSans-Bold-latin.woff2?late); size-adjust: 160%; } :root, body { --font-face: Late, sans-serif !important; }',
				}))
			})
		})
		await patient.goto('/apps/totem/totem', { waitUntil: 'domcontentloaded' }) // the page's load waits for the font
		const name = patient.locator('.t-card .name').first()
		await expect(name).toBeVisible()
		const size = () => name.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
		const before = await size()

		release()
		await expect.poll(size).toBeLessThan(before)
		expect((await patient.evaluate(share, [1, ACROSS[6][1]])).wrong).toEqual([])
		await context.close()
	})

	for (const [width, height] of DISPLAY_SIZES) {
		test(`display at ${width}x${height}`, async ({ browser }) => {
			const room = await (await browser.newContext({ locale: 'es-CL', viewport: { width, height } })).newPage()
			for (const [preferente, kind] of [[false, 'general'], [true, 'preferente']]) {
				const label = await callKind(preferente)
				await room.goto('/apps/totem/display/' + w.screen.slug)
				await expect(room.getByRole('status')).toContainText(label)
				expect(await room.evaluate(audit), kind).toEqual([])
			}
		})
	}
})
