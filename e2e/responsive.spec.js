// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The screens must adapt (docs/adr/0006): nobody knows what screen a clinic will have. For each
// screen size and each state of the totem and the display, no text may leave the screen, no text
// may be wider than its box, and no list row may overflow. Includes a stress case at the layouts'
// design limits: a 4-letter prefix of the widest letter, a 28-character servicio and a 13-character box.
// Each ticket and current turno is audited both general (WWWW-G-nnn, the widest label) and preferente
// (with its chip).

const { test, expect } = require('@playwright/test')
const { answerQuestion, call, callNew, login, nextPrefix, openQuestion, world } = require('./helpers')

const TOTEM_SIZES = [[1080, 1920], [720, 1280], [768, 1024], [1920, 1080], [1366, 768], [1024, 1024], [3840, 2160]]
const DISPLAY_SIZES = [[1920, 1080], [1366, 768], [1024, 768], [2560, 1080], [1080, 1920], [800, 480], [3840, 2160]]
// Four of the widest letter.
const PREFIX = 'WWWW'
// 13 of the 14 characters a box name may hold.
const BOX = 'Ventanilla 12'

/**
 * A unidad is never deleted, and a run that died before its cleanup leaves its box too: move the prefix and the box
 * name this file asks for off whatever holds them.
 *
 * @param page
 */
async function freePrefixAndBoxName(page) {
	for (const s of await call(page, 'GET', '/apps/totem/servicios')) {
		if (s.prefix === PREFIX) {
			await call(page, 'PUT', `/apps/totem/servicios/${s.id}`, { ...s, prefix: nextPrefix(), active: false })
		}
	}
	for (const b of await call(page, 'GET', '/apps/totem/boxes')) {
		if (b.name === BOX) {
			await call(page, 'PUT', `/apps/totem/boxes/${b.id}`, { ...b, name: `Previa ${b.id}` })
		}
	}
}

/** Problems on the current page, as short strings: empty means the layout holds. */
function audit() {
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
	// A footer is a strip at the bottom: nothing else may sit under it (the totem's bars once did).
	for (const foot of document.querySelectorAll('.t-foot, .d-foot')) {
		const f = foot.getBoundingClientRect()
		for (const other of document.querySelectorAll('.t-bar, .t-choice, .t-pager, .d-now, .d-list, .t-ticket')) {
			if (foot.contains(other)) {
				continue
			}
			const o = other.getBoundingClientRect()
			if (o.bottom > f.top + 1.5 && o.top < f.bottom - 1.5 && o.right > f.left && o.left < f.right) {
				bad.push('overlaps footer: ' + other.className.toString().slice(0, 20))
			}
		}
	}
	for (const bar of document.querySelectorAll('button, [role=button]')) {
		if (bar.scrollHeight > bar.clientHeight + 2) {
			bad.push('clipped ' + bar.textContent.trim().slice(0, 16))
		}
	}
	return [...new Set(bad)]
}

test.describe('screens adapt to any size', () => {
	test.setTimeout(240_000)
	let page
	let w

	test.beforeAll(async ({ browser }) => {
		page = await (await browser.newContext({ locale: 'es-CL' })).newPage()
		await login(page)
		await freePrefixAndBoxName(page)
		// 28 characters, the longest a servicio name may be.
		w = await world(page, { servicioName: (run) => 'Atención Odontológica ' + run.slice(-6), boxName: BOX, prefix: PREFIX })
		// A few calls so the display has a list; each display test calls its own current turno.
		for (let i = 0; i < 4; i++) {
			await call(page, 'POST', '/apps/totem/turnos', { servicioId: w.servicio.id, preferente: i % 2 === 0 })
			await call(page, 'POST', `/apps/totem/console/${w.box.id}/call`)
			await call(page, 'POST', `/apps/totem/console/${w.box.id}/start`)
			await call(page, 'POST', `/apps/totem/console/${w.box.id}/finish`)
		}
	})
	test.afterAll(async () => {
		await w?.cleanup()
	})

	/** Issues a turno of the given kind and serves the box until one of that kind is its called turno; returns its label. */
	async function callKind(preferente) {
		await call(page, 'POST', '/apps/totem/turnos', { servicioId: w.servicio.id, preferente })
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
			await call(page, 'POST', `${boxUrl}/call`)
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
			const patient = await (await browser.newContext({ locale: 'es-CL', viewport: { width, height } })).newPage()
			await patient.addInitScript(() => {
				window.print = () => {}
			})
			const bar = patient.getByRole('button', { name: new RegExp(w.servicio.name) })
			// No gives a general ticket (the widest number), Sí a preferente one (with its chip).
			for (const answer of ['No', 'Sí']) {
				await patient.goto('/apps/totem/totem')
				await expect(bar).toBeVisible()
				expect(await patient.evaluate(audit), 'home').toEqual([])

				await openQuestion(patient, w.servicio.name)
				await expect(patient.getByRole('button', { name: answer, exact: true })).toBeVisible()
				expect(await patient.evaluate(audit), 'question').toEqual([])

				await answerQuestion(patient, answer)
				await expect(patient.getByText('Tu turno')).toBeVisible()
				expect(await patient.evaluate(audit), `ticket after ${answer}`).toEqual([])
			}
		})
	}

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
