// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The screens must adapt (docs/adr/0006): nobody knows what screen a clinic will have. For each
// screen size and each state of the totem and the display, no text may leave the screen, no text
// may be wider than its box, and no list row may overflow. Includes a stress case at the layouts'
// design limits: a 4-letter prefix of the widest letter, a 60-character servicio, of several words or of one, and a
// 13-character box.
// Each ticket and current turno is audited both general (WWWW-G-nnn, the widest label) and preferente
// (with its chip).

const { test, expect } = require('@playwright/test')
const { deflateSync, inflateSync } = require('node:zlib')
const { FEED, LIST, LONG_NAME, LONG_WORD, TURNOS, answerQuestion, call, callNew, callNext, freeServicio, issue, kiosk, login, openQuestion, takeTurno, world } = require('./helpers')

const TOTEM_SIZES = [[1080, 1920], [720, 1280], [768, 1024], [1920, 1080], [1366, 768], [1024, 1024], [3840, 2160], [1280, 800], [800, 1280]]
const DISPLAY_SIZES = [[1920, 1080], [1366, 768], [1024, 768], [2560, 1080], [1080, 1920], [800, 480], [3840, 2160], [1280, 800], [800, 1280]]
// Four of the widest letter.
const PREFIX = 'WWWW'
// 13 of the 14 characters a box name may hold.
const BOX = 'Ventanilla 12'

/** One design pixel of a totem or a display this size: upright it is drawn at 1080x1920, across at 1920x1080. */
const designPixel = (width, height) => (width > height ? Math.min(width / 1920, height / 1080) : Math.min(width / 1080, height / 1920))

/** Problems on the current page, as short strings: empty means the layout holds. `k` is the screen's design pixel. */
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
		// A sixtieth of the height of a screen across.
		if (parseFloat(style.fontSize) < 18 * k - 0.1 && !el.closest('.t-sr')) {
			bad.push('too small to read ' + label)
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
	for (const button of document.querySelectorAll('button, [role=button]')) {
		if (button.scrollHeight > button.clientHeight + 2) {
			bad.push('clipped ' + button.textContent.trim().slice(0, 16))
		}
		if (button.getBoundingClientRect().height < 96 * k - 0.5) {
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

const NAMES = [LONG_NAME, 'SOME', LONG_WORD, 'Toma de Muestras', 'Vacunatorio', 'Sector Azul', 'Sector Verde', 'Sector Rojo', 'Sector Amarillo']

/** The first `n` of nine unidades: the longest name with the widest prefix, a long queue, and one closed, whose name is one long word. */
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
		// The words cut in two lines, of those that fit in one: all but the longest word.
		broken: cards.flatMap((card) => {
			const text = card.querySelector('.name').firstChild
			return [...text.data.matchAll(/\S+/g)].filter(({ 0: word, index }) => {
				const range = document.createRange()
				range.setStart(text, index)
				range.setEnd(text, index + word.length)
				return word.length < 60 && range.getClientRects().length > 1
			}).map(([word]) => word)
		}),
		wrong: cards.flatMap((card) => {
			const name = card.querySelector('.name')
			const text = name.parentElement
			const room = text.parentElement
			const drawn = text.style.getPropertyValue('--f')
			const size = Math.round(parseFloat(getComputedStyle(name).fontSize) / k)
			const fitsAt = (n) => {
				text.style.setProperty('--f', n)
				const fits = name.scrollWidth <= name.clientWidth && text.offsetHeight <= room.clientHeight
				text.style.setProperty('--f', drawn)
				return fits
			}
			return fitsAt(size) && (size === largest || (size < largest && !fitsAt(size + 1.5))) ? [] : [`${name.textContent} at ${size}`]
		}),
	}
}

// The drawings beside the question, each with its word.
const REASONS = ['60 años o más', 'Discapacidad', 'Cuidas a alguien']

/**
 * How the question shares the screen with its drawings and its two answers: `wrong` names each thing out of its place,
 * empty when none is. `k` is the totem's design pixel.
 */
function questionShare(k) {
	const box = (el) => el.getBoundingClientRect()
	const across = innerWidth > innerHeight
	const wrong = []
	const check = (holds, what) => holds || wrong.push(what)
	const probe = document.querySelector('.t-page').appendChild(document.createElement('i'))
	const theme = (name) => {
		probe.style.color = `var(--color-${name})`
		return getComputedStyle(probe).color
	}
	const asked = box(document.querySelector('.t-q'))
	const reasons = [...document.querySelectorAll('.t-why li')]
	const why = box(document.querySelector('.t-why'))
	const buttons = [...document.querySelectorAll('.t-choices button')]
	const [yes, no] = buttons.map(box)
	const type = (el) => ['fontSize', 'borderTopWidth'].map((name) => getComputedStyle(el)[name]).join()

	check(asked.top >= box(document.querySelector('.t-head')).bottom, 'the question under the header')
	check(asked.bottom <= why.top, 'the drawings under the question')
	for (const reason of reasons) {
		const drawing = reason.querySelector('svg')
		check(drawing && box(drawing).height >= 80 * k && box(drawing).bottom <= box(reason).bottom, `the drawing of ${reason.textContent}`)
		check(reason.scrollHeight <= reason.clientHeight, `the word ${reason.textContent}`)
	}
	check(across ? yes.left >= Math.max(asked.right, why.right) : yes.top >= why.bottom, 'the answers')
	check(yes.bottom <= no.top && Math.abs(yes.left - no.left) < 0.5, 'No under Sí')
	check(Math.abs(yes.width - no.width) < 0.5 && Math.abs(yes.height - no.height) < 0.5, 'the size of the answers')
	check(yes.height >= 250 * k, 'the height of the answers')
	check(type(buttons[0]) === type(buttons[1]), 'the type of the answers')
	check(innerHeight - no.bottom <= 60 * k, 'the space under the answers')
	for (const [button, back, ink] of [[buttons[0], 'primary-element', 'primary-element-text'], [buttons[1], 'main-background', 'main-text']]) {
		const style = getComputedStyle(button)
		check(style.backgroundColor === theme(back) && style.color === theme(ink), `the colours of ${button.textContent}`)
	}
	for (const el of document.querySelectorAll('.t-root button *')) {
		const says = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
		check(!says || getComputedStyle(el).fontWeight >= 700, `the weight of ${el.textContent.trim()}`)
	}
	probe.remove()
	return wrong
}

/**
 * How the turno shares the screen: the paper ticket, what to do next when it was printed, and «Terminar». `wrong` names
 * each thing out of its place, empty when none is. `k` is the totem's design pixel.
 */
function turnShare(k) {
	const box = (el) => el.getBoundingClientRect()
	const wrong = []
	const check = (holds, what) => holds || wrong.push(what)
	const ticket = document.querySelector('.t-ticket')
	const paper = box(ticket)
	const next = document.querySelector('.t-why')
	const end = box(document.querySelector('.totem button'))
	const number = ticket.querySelector('.num')
	const text = document.createRange()
	text.selectNodeContents(number)

	check(text.getClientRects().length === 1, 'the number in more than one line')
	check(box(text).width >= 0.9 * box(number.parentElement).width, `the number ${box(text).width} wide of ${box(number.parentElement).width}`)
	for (const part of ticket.querySelectorAll('*')) {
		const { top, right, bottom, left } = box(part)
		check(top >= paper.top - 1 && right <= paper.right + 1 && bottom <= paper.bottom + 1 && left >= paper.left - 1, `${part.className || part.tagName} out of the ticket`)
	}
	if (innerWidth > innerHeight && next) {
		check(box(next).left >= paper.right && box(next).bottom <= end.top && end.left >= paper.right, 'what to do next beside the ticket')
	} else {
		check((next ? paper.bottom <= box(next).top && box(next).bottom <= end.top : paper.bottom <= end.top), 'the parts under the ticket')
	}
	check(paper.top - box(document.querySelector('.t-head')).bottom <= 60 * k, 'the space over the ticket')
	check(innerHeight - end.bottom <= 60 * k && innerWidth - end.right <= 60 * k, 'the space around «Terminar»')
	return wrong
}

// The longest name the server takes for a ventanilla.
const LONG_BOX = 'Ventanilla 123'

/** The display's feed (lib/Service/DisplayFeed.php) once `n` turnos were called, the newest with `extra`. */
function feedOf(n, extra = {}) {
	return {
		pantalla: { name: 'Sala', volume: 0, voice: 'off' },
		day: '2026-12-26',
		llamados: Array.from({ length: n }, (_, i) => ({
			id: i + 1,
			label: `${PREFIX}-G-${120 + i}`,
			spoken: '',
			servicio: [LONG_NAME, 'Farmacia', LONG_WORD][i % 3],
			color: ['#1b7f4b', '#f2c230', '#1f5fbf'][i % 3],
			preferente: false,
			box: LONG_BOX,
			boxServicio: null,
			calledAt: i + 1,
			...(i === n - 1 ? extra : {}),
		})),
		cursor: n,
	}
}

/** Where the display leaves part of the screen empty, lets two parts meet or cuts a text, as short strings. `k` is its design pixel. */
function fill(k) {
	const bad = []
	const box = (el) => el.getBoundingClientRect()
	const one = (selector) => document.querySelector(selector) ?? bad.push('no ' + selector)
	/** `parts` follow one another from `from` down to `to`, each of them seen. */
	const stack = (name, parts, from, to) => {
		let y = from
		for (const part of parts) {
			if (Math.abs(box(part).top - y) > 1 || box(part).height < 40 * k) {
				bad.push(`${name}: a part from ${box(part).top} to ${box(part).bottom}, not from ${y}`)
			}
			y = box(part).bottom
		}
		if (Math.abs(y - to) > 1) {
			bad.push(`${name}: ends at ${y}, not at ${to}`)
		}
	}
	const [top, now, list, number] = ['.d-top', '.d-now', '.d-list', '.d-number .d-room > *'].map(one)
	if (bad.length > 0) {
		return bad
	}
	const rows = [...list.querySelectorAll('.d-row')]
	stack('screen', innerWidth <= innerHeight ? [top, now, list] : [top, now], 0, innerHeight)
	stack('call', [...now.children], box(now).top, box(now).bottom)
	if (rows.length === 6) {
		stack('list', list.children, box(list).top + list.clientTop, box(list).bottom)
	}
	const heights = rows.map((row) => box(row).height)
	if (Math.max(...heights) - Math.min(...heights) > 1) {
		bad.push(`rows of ${heights}`)
	}
	for (const band of [...now.children, ...rows]) {
		for (const text of band.querySelectorAll('*')) {
			if (box(text).top < box(band).top - 1 || box(text).bottom > box(band).bottom + 1 || box(text).right > box(band).right + 1) {
				bad.push('cut ' + text.textContent.trim().slice(0, 16))
			}
			if (text.scrollWidth > text.clientWidth && getComputedStyle(text).textOverflow === 'ellipsis') {
				bad.push('shortened ' + text.textContent.trim().slice(0, 16))
			}
		}
	}
	// Every ventanilla has the same name here: the unidad's gives way to it, in every row alike.
	const sizes = new Set(rows.map((row) => getComputedStyle(row.querySelector('b')).fontSize))
	if (sizes.size > 1) {
		bad.push(`ventanillas of ${[...sizes]}`)
	}
	// The number is as wide as its band lets it, or as large as the mock-up makes it.
	const text = document.createRange()
	text.selectNodeContents(number)
	if (text.getBoundingClientRect().width < 0.9 * box(number).width && parseFloat(getComputedStyle(number).fontSize) < 200 * k) {
		bad.push('small number')
	}
	return bad
}

/** The pixels a screen's one `notice` leaves empty under its `header` and at the other edges, and what leaves the notice. */
function fillWhole([header, notice]) {
	const box = (el) => el.getBoundingClientRect()
	notice = document.querySelector(notice)
	const { top, right, bottom, left } = box(notice)
	return {
		gaps: [top - box(document.querySelector(header)).bottom, innerWidth - right, innerHeight - bottom, left].map((gap) => Math.abs(Math.round(gap))),
		outside: [...notice.children].filter((el) => box(el).top < top || box(el).bottom > bottom).map((el) => el.textContent),
	}
}

/** The style that draws a page in the font of `src`, called `family`, with the descriptors of `more`. */
const fontStyle = (family, src, more = '') => `@font-face { font-family: "${family}"; src: ${src}; ${more} } :root, body { --font-face: "${family}", sans-serif !important; }`

// The fonts of a kiosk with Linux: DejaVu Sans is the widest.
const KIOSK_FONTS = ['DejaVu Sans Bold', 'Liberation Sans Bold']

/**
 * The open page is in `font` from here on, one that this computer has: fails when it has not.
 *
 * @param page
 * @param font
 */
async function useFont(page, font) {
	await page.addStyleTag({ content: fontStyle(font, `local("${font}")`) })
	await page.evaluate((font) => document.fonts.load(`700 1em "${font}"`), font)
}

/**
 * Every page `page` opens from here on is in Noto Sans at `percent` of its width, once that font arrives.
 *
 * @param page
 * @param percent
 */
function useWideFont(page, percent) {
	return page.addInitScript((textContent) => {
		document.addEventListener('DOMContentLoaded', () => {
			document.head.append(Object.assign(document.createElement('style'), { textContent }))
		})
	}, fontStyle('Wide', 'url(/core/fonts/NotoSans-Bold-latin.woff2?wide)', `size-adjust: ${percent}%;`))
}

/**
 * The rectangle that the text of `locator` is drawn in, whatever the width of its box.
 *
 * @param locator
 */
function inkOf(locator) {
	return locator.evaluate((el) => {
		const text = document.createRange()
		text.selectNodeContents(el)
		return text.getBoundingClientRect().toJSON()
	})
}

/**
 * What the browser prints on 80 mm paper of `height`: for each page with text, its lines, each as the glyphs drawn.
 *
 * @param page
 * @param height
 */
async function printed(page, height) {
	const pdf = (await page.pdf({ width: '80mm', height })).toString('latin1')
	return [...pdf.matchAll(/FlateDecode[^>]*>>\s*stream\r?\n([^]*?)\r?\nendstream/g)]
		.map(([, stream]) => inflateSync(Buffer.from(stream, 'latin1')).toString('latin1').match(/^BT$[^]*?^ET$/gm))
		.filter(Boolean)
		.map((lines) => lines.map((line) => line.match(/<\w+>(?= Tj)/g).join('')))
}

test('the reader of the printed paper keeps the last byte of a stream, one that ends in 0x0D too', async () => {
	const data = deflateSync('BT\n<89> Tj\nET')
	expect(data.at(-1), 'the last byte of the stream').toBe(0x0D)
	const pdf = Buffer.concat([Buffer.from('<</Filter /FlateDecode>> stream\n'), data, Buffer.from('\nendstream')])
	expect(await printed({ pdf: async () => pdf })).toEqual([['<89>']])
})

test.describe('screens adapt to any size', () => {
	test.setTimeout(240_000)
	let page
	let w

	test.beforeAll(async ({ browser }) => {
		page = await (await browser.newContext({ locale: 'es-CL' })).newPage()
		await login(page)
		await freeServicio(page, { prefix: PREFIX })
		// 60 characters, the longest a servicio name may be.
		w = await world(page, { servicioName: (run) => LONG_NAME.slice(0, 54) + run.slice(-6), boxName: BOX, prefix: PREFIX })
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
				await expect(patient.getByRole('heading', { level: 1 })).toHaveText(w.servicio.name)
				await expect(patient.locator('[aria-current=step]')).toHaveText('Responde')
				await expect(patient.locator('.t-why li')).toHaveText(REASONS)
				await expect(patient.locator('.t-why').getByRole('img'), 'drawings a screen reader meets').toHaveCount(0)
				await expect(patient.getByRole('button', { name: 'Sí', exact: true })).toHaveAccessibleDescription('Atención preferente')
				await expect(patient.getByRole('button', { name: 'No', exact: true })).toHaveAccessibleDescription('Atención general')
				expect(await patient.evaluate(audit, k), 'question').toEqual([])
				// Under the pointer an answer looks as it does at rest.
				await patient.addStyleTag({ content: '.t-root * { transition: none !important; }' })
				await patient.getByRole('button', { name: answer, exact: true }).hover()
				expect(await patient.evaluate(questionShare, k), 'question').toEqual([])

				await answerQuestion(patient, answer)
				await expect(patient.getByText('Tu turno')).toBeVisible()
				await expect(patient.locator('[aria-current=step]')).toHaveText('Retira tu ticket')
				await expect(patient.locator('.t-why li')).toHaveText(['Guarda tu ticket', 'Espera en la sala', 'Mira la pantalla'])
				expect(await patient.evaluate(audit, k), `ticket after ${answer}`).toEqual([])
				expect(await patient.evaluate(turnShare, k), `ticket after ${answer}`).toEqual([])
			}
		})
	}

	for (const [width, height] of TOTEM_SIZES) {
		test(`totem at ${width}x${height}: the question names a unidad of 60 characters, in a wide font too`, async ({ browser }) => {
			const k = designPixel(width, height)
			for (const wide of [false, true]) {
				const { patient, screen } = await kiosk(browser, 'about:blank')
				await screen.setViewportSize({ width, height })
				if (wide) {
					// As wide as DejaVu Sans, which a kiosk with no other font shows.
					await useWideFont(screen, 115)
				}
				for (const name of [LONG_NAME, LONG_WORD]) {
					await screen.route(LIST, (route) => route.fulfill({ json: [{ ...unidades(1)[0], name }] }))
					await screen.goto('/apps/totem/totem')
					await openQuestion(screen, name)
					await expect(screen.getByRole('heading', { level: 1 })).toHaveText(name)
					expect(await screen.evaluate(audit, k), `${name}, wide: ${wide}`).toEqual([])
					expect(await screen.evaluate(questionShare, k), `${name}, wide: ${wide}`).toEqual([])
				}
				await patient.close()
			}
		})
	}

	for (const font of [null, ...KIOSK_FONTS]) {
		test(`the paper the browser prints shows the widest number and a name of 60 characters whole, in ${font ?? 'its own font'}`, async ({ browser }) => {
			const { patient, screen } = await kiosk(browser, 'about:blank')
			const label = `${PREFIX}-P-128`
			let name
			await screen.route(LIST, (route) => route.fulfill({ json: [{ ...unidades(1)[0], name }] }))
			await screen.route(TURNOS, (route) => route.fulfill({ json: { id: 1, label, servicio: name, preferente: true, printed: null } }))
			const number = screen.locator('.paper .big')
			const size = () => number.evaluate((el) => getComputedStyle(el).fontSize)
			for (name of [LONG_NAME, LONG_WORD]) {
				await screen.emulateMedia({ media: 'screen' })
				await screen.goto('/apps/totem/totem')
				if (font) {
					await useFont(screen, font)
				}
				await takeTurno(screen, name, 'Sí')
				await expect(screen.locator('.paper .srv')).toHaveText(name)
				await expect(number).toHaveText(label)
				await screen.locator('.paper .est').evaluate((el, name) => el.replaceChildren(name), name)
				const before = await size()
				await screen.emulateMedia({ media: 'print' })
				const paper = await screen.locator('.paper').evaluate((el) => el.getBoundingClientRect().toJSON())
				const ink = await inkOf(screen.locator('.paper .srv'))
				expect(ink.width > 0 && ink.left >= paper.left && ink.right <= paper.right && ink.bottom <= paper.bottom, name).toBe(true)
				// Millimetres from the edge of the roll: of its 80, the printer reaches the 72 in the middle.
				const mm = (px) => px * 25.4 / 96
				// Every line and the dashed one, from the paper's own padding: 28 of the 384 units its 80 mm hold.
				const all = await inkOf(screen.locator('.paper'))
				expect(mm(all.left), 'the left edge of the widest line').toBeGreaterThanOrEqual(4)
				expect(mm(all.right), 'the right edge of the widest line').toBeLessThanOrEqual(76)
				expect(mm(all.top), 'the top of the first line').toBeCloseTo(28 * 80 / 384, 1)
				const { left: from, right: to } = await inkOf(number)
				const [left, right] = [from, to].map(mm)
				expect(left, 'the left edge of the number').toBeGreaterThanOrEqual(4)
				expect(right, 'the right edge of the number').toBeLessThanOrEqual(76)
				expect(right - left, 'the width of the number').toBeGreaterThan(68)
				// The browser does not measure again when it prints: the number has its size before.
				expect(await size(), 'the size of the number').toBe(before)
				// Paper shorter than the ticket: the ticket goes on to the next page, every line once.
				const [whole, ...more] = await printed(screen, '400mm')
				expect(more, 'pages after the first on paper longer than the ticket').toEqual([])
				const pages = await printed(screen, '60mm')
				expect(pages.flat(), 'the lines on paper of 60 mm').toEqual(whole)
				expect(pages.length, 'the pages of 60 mm').toBeGreaterThan(1)
			}
			await patient.close()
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
				expect(rest, `${listed} unidades`).toEqual({ rows, thin: [], broken: [], wrong: [] })
				expect(Math.min(...margins), `${listed} unidades`).toBeGreaterThan(0)
				expect(Math.max(...margins), `${listed} unidades`).toBeLessThanOrEqual(60)
				expect(covered, `${listed} unidades`).toBeGreaterThan(0.85)
			}
			// On the last list, the one of two pages, the pager's buttons keep their whole word.
			for (const font of [null, ...KIOSK_FONTS]) {
				if (font) {
					await useFont(patient, font)
				}
				expect(await patient.locator('.t-pager .button-vue__text').evaluateAll((words) => words
					.filter((word) => word.scrollWidth <= word.clientWidth && word.getBoundingClientRect().right <= innerWidth)
					.map((word) => word.textContent.trim())), font ?? 'its own font').toEqual(['Anterior', 'Siguiente'])
			}
			await context.close()
		})
	}

	for (const [width, height] of TOTEM_SIZES) {
		test(`totem at ${width}x${height}: a long name on the ticket, the ticket that did not print, the refusal, the lost connection, the address of no tótem and no unidad`, async ({ browser }) => {
			const k = designPixel(width, height)
			const context = await browser.newContext({ locale: 'es-CL', viewport: { width, height } })
			const patient = await context.newPage()
			let list
			let turno
			await patient.route(LIST, (route) => route.fulfill(list))
			await patient.route(TURNOS, (route) => route.fulfill(turno))
			const take = async (answer, name = LONG_NAME) => {
				list = { json: [{ ...unidades(1)[0], name }] }
				turno = answer
				await patient.goto('/apps/totem/totem')
				await openQuestion(patient, name)
				await answerQuestion(patient, 'Sí')
			}
			const buttons = patient.locator('.totem').getByRole('button')

			for (const [name, printed, says, steps] of [
				[LONG_NAME, true, 'Retira tu ticket y espera tu llamado.', 3],
				[LONG_WORD, true, 'Retira tu ticket y espera tu llamado.', 3],
				[LONG_NAME, false, 'No se pudo imprimir. Acércate a SOME.', 0],
			]) {
				await take({ json: { id: 1, label: `${PREFIX}-P-128`, servicio: name, preferente: true, printed } }, name)
				await expect(patient.locator('.t-ticket')).toContainText(says)
				await expect(patient.locator('.t-ticket')).toContainText(name)
				await expect(patient.locator('.t-why li')).toHaveCount(steps)
				await expect(buttons).toHaveText(['Terminar'])
				expect(await patient.evaluate(audit, k), says).toEqual([])
				expect(await patient.evaluate(turnShare, k), says).toEqual([])
			}

			const alert = patient.getByRole('alert')
			const expectNotice = async (notice, texts, actions) => {
				await expect(notice.locator('h2, p')).toHaveText(texts)
				await expect(buttons).toHaveText(actions)
				expect(await patient.evaluate(audit, k), texts[0]).toEqual([])
				expect(await patient.evaluate(fillWhole, ['.t-head', '.t-msg']), texts[0]).toEqual({ gaps: [0, 0, 0, 0], outside: [] })
			}
			const refusal = `Hoy ya no quedan turnos para ${LONG_NAME}.`
			await take({ status: 422, json: { message: refusal } })
			await expectNotice(alert, [refusal], ['Volver al inicio'])

			list = { status: 500, json: {} }
			await patient.goto('/apps/totem/totem')
			await expectNotice(alert, ['Sin conexión', 'Acércate a SOME.', 'Reintentando…'], [])

			list = { status: 404, json: { message: 'Este tótem ya no existe.' } }
			await patient.goto('/apps/totem/totem')
			await expectNotice(alert, ['Este tótem no existe', 'Acércate a SOME.', 'Revisa la dirección en Tótem, Tótems.'], [])

			list = { json: [] }
			await patient.goto('/apps/totem/totem')
			await expectNotice(patient.locator('.t-msg'), ['Aún no hay unidades', 'Agrégalas en Tótem, Unidades y ventanillas.'], [])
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
		await patient.route('**/NotoSans-Bold-latin.woff2?wide', async (route) => {
			await held
			await route.continue()
		})
		await useWideFont(patient, 160)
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
			const k = designPixel(width, height)
			const room = await (await browser.newContext({ locale: 'es-CL', viewport: { width, height } })).newPage()
			for (const [preferente, kind] of [[false, 'general'], [true, 'preferente']]) {
				const label = await callKind(preferente)
				await room.goto('/apps/totem/display/' + w.screen.slug)
				await expect(room.getByRole('status')).toContainText(label)
				expect(await room.evaluate(audit, k), kind).toEqual([])
				expect(await room.evaluate(fill, k), kind).toEqual([])
			}
		})

		test(`display at ${width}x${height}: before the first call, one call, seven, three that wait, and no Pantalla`, async ({ browser }) => {
			const k = designPixel(width, height)
			const context = await browser.newContext({ locale: 'es-CL', viewport: { width, height } })
			const room = await context.newPage()
			let answer
			// As the server does, only the llamados after the last one the page read.
			await room.route(FEED, (route) => {
				const since = Number(new URL(route.request().url()).searchParams.get('since'))
				return route.fulfill({ ...answer, json: { ...answer.json, llamados: answer.json.llamados?.filter(({ id }) => id > since) } })
			})
			const open = async (response, shown) => {
				answer = response
				await room.goto('/apps/totem/display/sala')
				await expect(room.getByRole('status')).toContainText(shown)
				expect(await room.evaluate(audit, k), shown).toEqual([])
			}

			const openWhole = async (response, shown) => {
				await open(response, shown)
				expect(await room.evaluate(fillWhole, ['.d-top', '.d-idle']), shown).toEqual({ gaps: [0, 0, 0, 0], outside: [] })
			}

			await openWhole({ json: feedOf(0) }, 'Espera aquí tu llamado')

			for (const [n, extra] of [
				[1, {}],
				[7, {}],
				[7, { servicio: LONG_NAME, preferente: true, label: `${PREFIX}-P-123`, boxServicio: LONG_NAME }],
				[7, { servicio: LONG_WORD, preferente: true, label: `${PREFIX}-P-124`, boxServicio: LONG_WORD }],
				[7, { servicio: 'SOME', label: 'SOM-G-001', box: 'Box 1' }],
			]) {
				await open({ json: feedOf(n, extra) }, extra.label ?? `${PREFIX}-G-${119 + n}`)
				await expect(room.locator('.d-row')).toHaveCount(n - 1)
				expect(await room.evaluate(fill, k), JSON.stringify(extra)).toEqual([])
			}

			// Those called since the page opened: one takes the card and the rest wait under «Enseguida».
			for (const waiting of [1, 2, 3]) {
				await open({ json: feedOf(7) }, `${PREFIX}-G-126`)
				answer = { json: feedOf(8 + waiting) }
				await expect(room.locator('.d-next .d-label')).toHaveText([128, 129, 130].slice(0, waiting).map((n) => `${PREFIX}-G-${n}`))
				await expect(room.locator('.d-row')).toHaveCount(6)
				expect(await room.evaluate(audit, k), `${waiting} under «Enseguida»`).toEqual([])
				expect(await room.evaluate(fill, k), `${waiting} under «Enseguida»`).toEqual([])
			}

			answer = { status: 500, json: {} }
			await expect(room.getByText('Sin conexión', { exact: true })).toBeVisible()
			expect(await room.evaluate(audit, k), 'offline').toEqual([])
			expect(await room.evaluate(fill, k), 'offline').toEqual([])

			await openWhole({ status: 404, json: { message: 'Esa pantalla no existe.' } }, 'Esta pantalla no existe. Revisa la dirección en Tótem, Pantallas.')
			await context.close()
		})
	}
})
