// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Shared plumbing for the end-to-end tests: log in as the instance's admin, talk to the admin
// endpoints with the session's request token, build (and tear down) a small world of one
// servicio, one box and one pantalla with names that cannot collide with an earlier run, open a
// kiosk page as a patient or a Pantalla that counts its chimes, choose a ventanilla, make a llamado or several between
// two answers of a Pantalla's feed, and take a turno at the Tótem past its double-tap windows.

const { chromium, expect } = require('@playwright/test')
const { channel, contextOptions, soundBlockedOptions } = require('./browser')

/**
 *
 * @param page
 * @param user
 * @param password
 */
async function login(page, user = 'admin', password = 'admin') {
	await page.goto('/login')
	await page.fill('input[name=user]', user)
	await page.fill('input[name=password]', password)
	await page.click('button[type=submit]')
	await page.waitForURL(/\/apps\//)
	// A fresh instance shows its admin a modal wizard (`make instance-up` disables it; this covers others).
	const wizard = page.getByRole('dialog').getByRole('button', { name: 'Cerrar' })
	if (await wizard.isVisible({ timeout: 1500 }).catch(() => false)) {
		await wizard.click()
	}
}

/**
 * Call an app endpoint from inside the logged-in page, so the request token is the session's own.
 *
 * @param page
 * @param method
 * @param url
 * @param body
 */
async function call(page, method, url, body) {
	return page.evaluate(async ([m, u, b]) => {
		const res = await fetch(u, {
			method: m,
			headers: { 'Content-Type': 'application/json', requesttoken: window.OC.requestToken },
			body: b === undefined ? undefined : JSON.stringify(b),
		})
		const text = await res.text()
		if (!res.ok) {
			// The app answers a refusal as { message: <a Spanish sentence> }: show the sentence, not escaped JSON.
			let detail = text
			try {
				detail = JSON.parse(text).message ?? text
			} catch { /* not JSON */ }
			throw new Error(`${m} ${u} answered ${res.status}: ${detail}`)
		}
		return text ? JSON.parse(text) : null
	}, [method, url, body])
}

// Each worker counts its prefixes up from a number of its own: Playwright starts worker 0, 1, … in that order, so
// 4000 per index keeps their ranges apart within a run. The clock's seconds only make a clash with an earlier run on
// the same instance unlikely.
let prefixes = Math.floor(Date.now() / 1000) + 4000 * Number(process.env.TEST_WORKER_INDEX)

/**
 * A prefix no other servicio of the run holds. A spec that creates a servicio beside its world's asks for one here:
 * a servicio stays stored (switched off) after its test, and the create refuses a prefix any stored one holds.
 * It is 4 characters, a digit first, so it is never a word a spec chooses (`WWWW`).
 */
function nextPrefix() {
	return (prefixes++ % (10 * 36 ** 3)).toString(36).toUpperCase().padStart(4, '0')
}

/**
 * `servicioName(run)` and `boxName` override the names (the servicio's must stay unique: it gets the run id;
 * the box's default is `Ventanilla` + the prefix, which differs per worker and per world);
 * `prefix` overrides the servicio's prefix; cleanup switches the servicio off carrying that same prefix.
 * A servicio open all day, a box that covers it and a pantalla that shows it. `pantalla` sets the
 * pantalla's sound; the default is silent so a test run makes no noise.
 *
 * @param page
 * @param root0
 * @param root0.pantalla
 * @param root0.servicioName
 * @param root0.boxName
 * @param root0.prefix
 */
async function world(page, { pantalla = { volume: 0, voice: 'off' }, servicioName, boxName, prefix } = {}) {
	// The worker's pid then the clock, concatenated: a sum lets a clock difference cancel the pid, and one
	// run id must not name two worlds — the later create broke the unique slug index as a 500 (#184).
	const run = (process.pid.toString(36) + Date.now().toString(36)).toUpperCase()
	prefix ??= nextPrefix()
	const servicio = await call(page, 'POST', '/apps/totem/servicios', {
		name: servicioName ? servicioName(run) : `Farmacia ${run}`,
		prefix,
		color: '#0b6e69',
		opens: '00:00',
		closes: '23:59',
		dailyQuota: null,
	})
	// No space: `Ventanilla` + the 4-character prefix is exactly the 14 a box name may hold (Fields::text).
	const box = await call(page, 'POST', '/apps/totem/boxes', { name: boxName ?? `Ventanilla${prefix}`, servicioIds: [servicio.id] })
	const screen = await call(page, 'POST', '/apps/totem/pantallas', { name: `Sala ${run}`, servicioIds: [servicio.id], ...pantalla })

	return {
		servicio,
		box,
		screen,
		prefix,
		/** Leave the instance as found: free the box, then remove what can be removed and switch the servicio off. */
		async cleanup() {
			const state = await call(page, 'GET', `/apps/totem/console/${box.id}/state`).catch(() => null)
			if (state?.current?.estado === 'called') {
				await call(page, 'POST', `/apps/totem/console/${box.id}/absent`)
			}
			if (state?.current?.estado === 'in_service') {
				await call(page, 'POST', `/apps/totem/console/${box.id}/finish`)
			}
			await call(page, 'DELETE', `/apps/totem/boxes/${box.id}`).catch(() => {})
			await call(page, 'DELETE', `/apps/totem/pantallas/${screen.id}`).catch(() => {})
			await call(page, 'PUT', `/apps/totem/servicios/${servicio.id}`, { ...servicio, active: false, prefix }).catch(() => {})
		},
	}
}

/**
 * From its next load on, `target` (a page or a context) counts the browser's prints on window.__prints instead of
 * opening a dialog.
 *
 * @param target
 */
async function countPrints(target) {
	await target.addInitScript(() => {
		window.__prints = 0
		window.print = () => {
			window.__prints += 1
		}
	})
}

/**
 * A patient at a kiosk page, its prints counted.
 *
 * @param browser
 * @param path
 */
async function kiosk(browser, path) {
	const patient = await browser.newContext({ locale: 'es-CL', viewport: { width: 1080, height: 1920 } })
	await countPrints(patient)
	const screen = await patient.newPage()
	await screen.goto(path)
	return { patient, screen }
}

/**
 * Sí and No ignore a tap within 500 ms of the servicio card tap, and servicio cards one within 500 ms of a return home.
 *
 * @param page
 */
async function waitOutDoubleTap(page) {
	await page.waitForTimeout(500)
}

/**
 * A patient at the Tótem taps the card of the servicio named `servicioName` once a way home's double-tap window is over.
 *
 * @param page
 * @param servicioName
 */
async function openQuestion(page, servicioName) {
	await waitOutDoubleTap(page)
	await page.getByRole('button', { name: new RegExp(servicioName) }).click()
}

/**
 * The patient answers the preferente question with `answer` ("Sí" or "No") once the servicio card's double-tap window is over.
 *
 * @param page
 * @param answer
 */
async function answerQuestion(page, answer) {
	await waitOutDoubleTap(page)
	await page.getByRole('button', { name: answer, exact: true }).click()
}

/**
 * A patient at the Tótem takes a turno for the servicio named `servicioName`, answering the question with `answer`.
 *
 * @param page
 * @param servicioName
 * @param answer
 */
async function takeTurno(page, servicioName, answer) {
	await openQuestion(page, servicioName)
	await answerQuestion(page, answer)
}

// The longest names a unidad may have (ServicioService), of the widest letters: of several words, and of one that no
// space breaks.
const LONG_NAME = 'Atención Odontológica de Niños y Adolescentes del Sector WMW'
const LONG_WORD = 'WM'.repeat(30)

/** The list of unidades, the one a Tótem polls. */
const LIST = /\/apps\/totem\/public\/servicios/

/** Every request that takes a turno. */
const TURNOS = /\/apps\/totem\/turnos/

/** The request for the statistics of a period. */
const STATS = /\/stats\?/

/** The app's own bundle, one per page. */
const APP_SCRIPTS = /\/js\/totem-(totem|display|staff)\.js/

/** Any Pantalla's feed request, the one the display polls. */
const FEED = /\/apps\/totem\/display\/[^/]+\/feed/

/**
 * A fresh Tótem with its world's servicio on it, on a paused clock that only the test moves: `card` is the servicio's.
 *
 * @param browser
 * @param page the admin's page, not logged in yet
 */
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

/**
 * A browser that blocks the sound of a page until someone touches it: the test that launches it closes it.
 */
const launchSoundBlocked = () => chromium.launch({ channel, ...soundBlockedOptions })

/**
 * From its next load on, `page` keeps its AudioContext on window.__audio and counts its chimes: every one it rings
 * builds one compressor.
 *
 * @param page
 */
async function countChimes(page) {
	await page.addInitScript(() => {
		window.__chimes = 0
		const Native = window.AudioContext
		window.AudioContext = class extends Native {
			constructor(...args) {
				super(...args)
				window.__audio = this
			}

			createDynamicsCompressor() {
				window.__chimes += 1
				return super.createDynamicsCompressor()
			}
		}
	})
}

/**
 * Record every bundled-voice worker the room starts in window.__voiceWorkers: its voice, whether it loaded, the phrases it was asked to say, whether it answered with audio, whether it was ended.
 *
 * @param room
 */
async function recordVoiceWorkers(room) {
	await room.addInitScript(() => {
		window.__voiceWorkers = []
		const Native = window.Worker
		window.Worker = class extends Native {
			constructor(...args) {
				super(...args)
				this.record = { voice: null, ready: false, said: [], spoke: false, terminated: false }
				window.__voiceWorkers.push(this.record)
				this.addEventListener('message', ({ data }) => {
					if (data?.type === 'ready') {
						this.record.ready = true
					}
					if (data?.type === 'audio') {
						this.record.spoke = true
					}
				})
			}

			postMessage(message, ...rest) {
				if (message?.type === 'init') {
					this.record.voice = message.voice
				}
				if (message?.type === 'say') {
					this.record.said.push(message.text)
				}
				return super.postMessage(message, ...rest)
			}

			terminate() {
				this.record.terminated = true
				return super.terminate()
			}
		}
	})
}

/**
 * The display of `w`'s Pantalla on a touch screen, its chimes counted.
 *
 * @param browser
 * @param w
 */
async function openDisplay(browser, w) {
	const room = await (await browser.newContext({ ...contextOptions, hasTouch: true })).newPage()
	await countChimes(room)
	// Once the server has given the first feed answer, a llamado is new.
	await Promise.all([room.waitForResponse(FEED), room.goto('/apps/totem/display/' + w.screen.slug)])
	return room
}

/**
 * The chimes `room` (from countChimes) has rung so far.
 *
 * @param room
 */
const chimes = (room) => room.evaluate(() => window.__chimes)

/**
 * A unidad is never deleted, only switched off: move the `name` or the `prefix` a spec asks for off whatever unidad
 * of an earlier test or run holds it.
 *
 * @param page
 * @param root0
 * @param root0.name
 * @param root0.prefix
 */
async function freeServicio(page, { name, prefix }) {
	for (const s of await call(page, 'GET', '/apps/totem/servicios')) {
		if (s.name === name || s.prefix === prefix) {
			await call(page, 'PUT', `/apps/totem/servicios/${s.id}`, { ...s, name: `Previa ${s.id}`, prefix: nextPrefix(), active: false })
		}
	}
}

/**
 * The tile of the unidad named `name`, in «Atender» or in «Unidades y ventanillas».
 *
 * @param page
 * @param name
 */
const tileOf = (page, name) => page.getByRole('article', { name, exact: true })

/**
 * Opens «Atender» on a computer that remembers no ventanilla and chooses `w`'s, under its unidad.
 *
 * @param page
 * @param w
 */
async function chooseVentanilla(page, w) {
	await page.goto('/apps/totem/box')
	await tileOf(page, w.servicio.name).getByRole('button', { name: w.box.name }).click()
}

/**
 * Issues a turno of `w`'s servicio.
 *
 * @param page
 * @param w
 * @param preferente
 */
const issue = (page, w, preferente) => call(page, 'POST', '/apps/totem/turnos', { servicioId: w.servicio.id, preferente })

/**
 * Calls the next turno at `w`'s box, free and with an issued turno; answers the called one.
 * A turno still waiting when its Día ends is never called: the box then finds none, and a new one is issued.
 *
 * @param page
 * @param w
 * @param preferente the kind of the new turno
 */
async function callNext(page, w, preferente) {
	const callUrl = `/apps/totem/console/${w.box.id}/call`
	try {
		return (await call(page, 'POST', callUrl)).current
	} catch (error) {
		if (!error.message.includes('No hay turnos en espera.')) {
			throw error
		}
		await issue(page, w, preferente)
		return (await call(page, 'POST', callUrl)).current
	}
}

/**
 * Frees the box of its called turno, takes a new one and calls it; answers its label.
 *
 * @param page
 * @param w
 * @param preferente
 */
async function callNew(page, w, preferente = false) {
	const { current } = await call(page, 'GET', `/apps/totem/console/${w.box.id}/state`)
	if (current?.estado === 'called') {
		await call(page, 'POST', `/apps/totem/console/${w.box.id}/absent`)
	}
	await issue(page, w, preferente)
	return (await callNext(page, w, preferente)).label
}

/**
 * A second ventanilla of `w`'s unidad, for callNew and call; its cleanup frees it of its called turno and deletes it,
 * before the one of `w`.
 *
 * @param page
 * @param w
 */
async function secondVentanilla(page, w) {
	const box = await call(page, 'POST', '/apps/totem/boxes', { name: `Otra ${w.prefix}`, servicioIds: [w.servicio.id] })
	return {
		...w,
		box,
		async cleanup() {
			await call(page, 'POST', `/apps/totem/console/${box.id}/absent`)
			await call(page, 'DELETE', `/apps/totem/boxes/${box.id}`)
		},
	}
}

/**
 * Holds the next question `room` asks its feed until `make` has made its llamados, so one answer brings them all;
 * answers what `make` does.
 *
 * @param room
 * @param make
 */
async function inOneAnswer(room, make) {
	let release
	const made = new Promise((resolve) => {
		release = resolve
	})
	await new Promise((asked) => {
		room.route(FEED, async (route) => {
			asked()
			await made
			await route.continue()
		}, { times: 1 })
	})
	const llamados = await make()
	release()
	return llamados
}

/** The staff app's sections: the entry of each in the menu, its address and its title. */
const SECTIONS = [
	{ link: 'Atender', path: '/apps/totem/box', title: 'Elige tu ventanilla' },
	{ link: 'Estadísticas', path: '/apps/totem/estadisticas', title: 'Estadísticas' },
	{ link: 'Unidades y ventanillas', path: '/apps/totem/admin#servicios', title: 'Unidades y ventanillas' },
	{ link: 'Pantallas', path: '/apps/totem/admin#pantallas', title: 'Pantallas' },
	{ link: 'Tótems', path: '/apps/totem/admin#totems', title: 'Tótems' },
]

/**
 * The staff app's menu.
 *
 * @param page
 */
const menu = (page) => page.getByRole('navigation', { name: 'Tótem' })

/**
 * The title of the section named `name`.
 *
 * @param page
 * @param name
 */
const titleOf = (page, name) => page.getByRole('heading', { level: 2, name, exact: true }).first()

/**
 * Opens each view of the staff app in turn, then «Atender» with `w`'s ventanilla chosen, and runs `check` with
 * its name. The instance needs a unidad, a pantalla and a tótem.
 *
 * @param page
 * @param w
 * @param check
 */
async function onEachView(page, w, check) {
	for (const { link, path, title } of SECTIONS) {
		await page.goto(path)
		await page.reload()
		await expect(titleOf(page, title)).toBeVisible()
		await expect(page.locator('.totem-tile, .totem-stats__cols').first()).toBeVisible()
		await check(link)
	}
	await chooseVentanilla(page, w)
	await expect(page.locator('.totem-box__work')).toBeVisible()
	await check('Atender, with a ventanilla')
}

/**
 * Whether the text of `inner` ends inside `outer`, both locators.
 *
 * @param inner
 * @param outer
 */
async function textInside(inner, outer) {
	return inner.evaluate((element, container) => {
		const range = document.createRange()
		range.selectNodeContents(element)
		return range.getBoundingClientRect().right <= container.getBoundingClientRect().right
	}, await outer.elementHandle())
}

const sidebarOf = (page) => page.getByRole('complementary')
const nameField = (page) => sidebarOf(page).getByLabel('Nombre', { exact: true })
const openUnidad = (page, name) => tileOf(page, name).getByRole('button', { name: `Editar unidad ${name}` }).click()
/** The row of the ventanilla named `name` in the tile of its unidad, which opens its editor. */
const rowOf = (page, unidad, name) => tileOf(page, unidad).getByRole('listitem').getByRole('button', { name })
/** What the rows of a unidad say while each of these ventanillas attends only that unidad. */
const only = (unidad, ...names) => names.map((name) => `${name} Solo ${unidad}`)
const saveUnidad = (page) => sidebarOf(page).getByRole('button', { name: 'Guardar unidad' }).click()
const saveVentanilla = (page) => sidebarOf(page).getByRole('button', { name: 'Guardar ventanilla' }).click()
/** Presses `label` («Eliminar ventanilla») in the open editor, and «Sí, eliminar». */
async function pressDelete(page, label) {
	await sidebarOf(page).getByRole('button', { name: label }).click()
	await sidebarOf(page).getByRole('button', { name: 'Sí, eliminar' }).click()
}
const closeEditor = (page) => sidebarOf(page).getByRole('button', { name: 'Cerrar barra lateral' }).click()

module.exports = { APP_SCRIPTS, FEED, LIST, LONG_NAME, LONG_WORD, SECTIONS, STATS, TURNOS, answerQuestion, call, callNew, callNext, chimes, chooseVentanilla, closeEditor, countChimes, countPrints, freeServicio, inOneAnswer, issue, kiosk, launchSoundBlocked, login, menu, nameField, nextPrefix, onEachView, only, openDisplay, openQuestion, openUnidad, pausedTotem, pressDelete, recordVoiceWorkers, rowOf, saveUnidad, saveVentanilla, secondVentanilla, sidebarOf, takeTurno, textInside, tileOf, titleOf, world }
