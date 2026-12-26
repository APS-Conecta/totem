import { loadState } from '@nextcloud/initial-state'
import { mount } from '@vue/test-utils'
// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StaffApp from './StaffApp.vue'
import { box } from '../api.js'

vi.mock('@nextcloud/initial-state', () => ({ loadState: vi.fn() }))
vi.mock('../api.js', async (importOriginal) => ({ ...(await importOriginal()), box: { boxes: vi.fn() } }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (path) => '/index.php' + path }))

// The sections have their own tests; here they only say which one is showing.
const stub = (id) => ({ template: `<div data-section="${id}" />` })
const BoxStub = { ...stub('box'), props: ['overview', 'offline'], emits: ['refresh'] }
const STUBS = { BoxView: BoxStub, StatsView: stub('estadisticas'), ServiciosView: stub('servicios'), PantallasView: stub('pantallas'), TotemsView: stub('totems') }

let wrapper

function open(section = 'box', url = '/index.php/apps/totem/box') {
	window.history.replaceState(null, '', url)
	loadState.mockReturnValue(section)
	// Nextcloud's page shell provides this; NcContent teleports its skip links into it.
	document.body.innerHTML = '<div id="skip-actions"></div>'
	wrapper = mount(StaffApp, { attachTo: document.body, global: { stubs: STUBS } })
	return wrapper
}

const showing = () => wrapper.find('[data-section]').attributes('data-section')
const item = (name) => wrapper.findAll('.app-navigation-entry').find((e) => e.text() === name)
const link = (name) => item(name).find('a')

const NOBODY = { servicios: [], boxes: [] }

/** Gives the window a width: jsdom has none, and Nextcloud reads it here. */
function resizeTo(width) {
	Object.defineProperty(document.documentElement, 'clientWidth', { value: width, configurable: true })
	window.dispatchEvent(new Event('resize'))
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
	vi.clearAllMocks()
	box.boxes.mockReset().mockResolvedValue(NOBODY)
	resizeTo(1366)
})
afterEach(() => {
	vi.useRealTimers()
	wrapper?.unmount()
	wrapper = undefined
	window.history.replaceState(null, '', '/')
})

describe('the menu', () => {
	it('has two labelled groups, Operación and Configuración, with their sections in order', () => {
		open()

		const groups = wrapper.findAll('ul[aria-labelledby]')
		expect(groups.map((g) => document.getElementById(g.attributes('aria-labelledby')).textContent.trim())).toEqual(['Operación', 'Configuración'])
		expect(groups.map((g) => g.findAll('.app-navigation-entry').map((e) => e.text()))).toEqual([
			['Atender', 'Estadísticas'],
			['Unidades y ventanillas', 'Pantallas', 'Tótems'],
		])
	})

	it('is a row with the same entries and the link to the totem on a phone, and Nextcloud\'s menu from 512px on', async () => {
		Element.prototype.scrollIntoView = vi.fn()
		resizeTo(511)
		open()
		const entries = () => wrapper.findAll('nav a').map((a) => a.text())
		const all = ['Atender', 'Estadísticas', 'Unidades y ventanillas', 'Pantallas', 'Tótems', 'Abrir tótem']

		expect(wrapper.find('nav.totem-menu').attributes('aria-label')).toBe('Tótem')
		expect(entries()).toEqual(all)

		resizeTo(512)
		await wrapper.vm.$nextTick()
		expect(wrapper.find('nav.totem-menu').exists()).toBe(false)
		expect(wrapper.find('nav#app-navigation-vue').attributes('aria-label')).toBe('Tótem')
		expect(entries()).toEqual(all)
	})

	it('is the same for everybody: configuration is there without any admin flag', () => {
		open()
		expect(item('Unidades y ventanillas')).toBeDefined()
		expect(item('Pantallas')).toBeDefined()
	})

	it('offers a link that opens the totem in a new tab', () => {
		open()

		const a = wrapper.findAll('a').find((candidate) => candidate.text() === 'Abrir tótem')
		expect(a.attributes('href')).toBe('/index.php/apps/totem/totem')
		expect(a.attributes('target')).toBe('_blank')
		expect(a.attributes('rel')).toContain('noopener')
	})
})

describe('the menu entries', () => {
	it('are real links to the address of their section, so they can be opened in a new tab', () => {
		open()

		expect(['Atender', 'Estadísticas', 'Unidades y ventanillas', 'Pantallas', 'Tótems'].map((name) => link(name).attributes('href'))).toEqual([
			'/index.php/apps/totem/box',
			'/index.php/apps/totem/estadisticas',
			'/index.php/apps/totem/admin#servicios',
			'/index.php/apps/totem/admin#pantallas',
			'/index.php/apps/totem/admin#totems',
		])
	})

	it('add one history entry when clicked, not two: the click does not also follow the link', async () => {
		open()
		const before = window.history.length

		await link('Estadísticas').trigger('click')

		expect(window.history.length).toBe(before + 1)
	})

	it('are left to the browser when clicked with a modifier key, so ctrl-click opens a new tab', async () => {
		open()

		await link('Estadísticas').trigger('click', { ctrlKey: true })

		expect(showing()).toBe('box')
		expect(window.location.pathname).toBe('/index.php/apps/totem/box')
	})
})

describe('the section showing', () => {
	it.each(['box', 'estadisticas', 'servicios', 'pantallas', 'totems'])('opens %s when the server says so', (section) => {
		open(section)
		expect(showing()).toBe(section)
		expect(wrapper.findAll('[data-section]')).toHaveLength(1)
	})

	it('marks the menu entry of that section as the current page', () => {
		open('estadisticas', '/index.php/apps/totem/estadisticas')

		expect(link('Estadísticas').attributes('aria-current')).toBe('page')
		expect(link('Atender').attributes('aria-current')).toBeUndefined()
	})

	it('opens the configuration section the address names after the #', () => {
		open('servicios', '/index.php/apps/totem/admin#pantallas')
		expect(showing()).toBe('pantallas')
	})

	it('opens Unidades y ventanillas at the address Ventanillas had', () => {
		open('servicios', '/index.php/apps/totem/admin#boxes')
		expect(showing()).toBe('servicios')
	})

	it('opens Box when the server gave nothing to go on', () => {
		window.history.replaceState(null, '', '/index.php/apps/totem/')
		loadState.mockImplementation(() => {
			throw new Error('no initial state')
		})
		document.body.innerHTML = '<div id="skip-actions"></div>'
		wrapper = mount(StaffApp, { attachTo: document.body, global: { stubs: STUBS } })

		expect(showing()).toBe('box')
	})
})

describe('moving between sections', () => {
	it('shows the section chosen, without reloading, and puts its address in the history', async () => {
		open()

		await link('Estadísticas').trigger('click')

		expect(showing()).toBe('estadisticas')
		expect(window.location.pathname).toBe('/index.php/apps/totem/estadisticas')
		expect(link('Estadísticas').attributes('aria-current')).toBe('page')
		expect(link('Atender').attributes('aria-current')).toBeUndefined()
	})

	it('gives each configuration section its own # on the shared address', async () => {
		open()

		await link('Tótems').trigger('click')

		expect(window.location.pathname + window.location.hash).toBe('/index.php/apps/totem/admin#totems')
		expect(showing()).toBe('totems')
	})

	it('follows the back button to the section before', async () => {
		open()
		await link('Estadísticas').trigger('click')
		await link('Unidades y ventanillas').trigger('click')

		window.history.back()
		await vi.waitFor(() => expect(showing()).toBe('estadisticas'))
		expect(link('Estadísticas').attributes('aria-current')).toBe('page')
	})
})

describe('the overview of the queues', () => {
	const settle = () => vi.advanceTimersByTimeAsync(0)
	const waiting = (...numbers) => ({ servicios: numbers.map((n, id) => ({ id, waiting: n })), boxes: [] })
	const counter = () => wrapper.find('.app-navigation-entry__counter-wrapper')
	const boxView = () => wrapper.findComponent(BoxStub)

	it('puts the number of turnos waiting in all the unidades beside Atender, and none when nobody waits', async () => {
		box.boxes.mockResolvedValueOnce(waiting(2, 3)).mockResolvedValueOnce(waiting(0, 0))
		open('estadisticas', '/index.php/apps/totem/estadisticas')
		expect(counter().text()).toBe('')
		await settle()
		expect(counter().text()).toMatch(/^5\s*en espera$/)

		await vi.advanceTimersByTimeAsync(10_000)
		expect(counter().text()).toBe('')
	})

	it('is asked for every 10 seconds, once whatever the section, and no more when the page goes away', async () => {
		open()
		await settle()
		expect(box.boxes).toHaveBeenCalledTimes(1)
		await link('Estadísticas').trigger('click')
		await vi.advanceTimersByTimeAsync(9_999)
		expect(box.boxes).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(1)
		expect(box.boxes).toHaveBeenCalledTimes(2)

		wrapper.unmount()
		await vi.advanceTimersByTimeAsync(30_000)
		expect(box.boxes).toHaveBeenCalledTimes(2)
	})

	it.each([
		['its menu link', () => link('Atender').trigger('click')],
		['the back button', () => window.history.back()],
	])('is asked for at once when Atender opens from another section by %s', async (_, goBack) => {
		const created = { servicios: [], boxes: [{ id: 9, name: 'Ventanilla 2', servicioIds: [1] }] }
		box.boxes.mockResolvedValueOnce(NOBODY).mockResolvedValueOnce(created)
		open()
		await settle()
		await link('Unidades y ventanillas').trigger('click')

		await goBack()
		await vi.waitFor(() => expect(showing()).toBe('box'))
		await settle()

		expect(boxView().props('overview')).toEqual(created)
	})

	it('goes to Atender, with the lost connection and its return', async () => {
		box.boxes.mockResolvedValueOnce(waiting(1)).mockRejectedValueOnce(new Error('Network Error'))
		open()
		expect(boxView().props()).toEqual({ overview: null, offline: false })
		await settle()
		expect(boxView().props()).toEqual({ overview: waiting(1), offline: false })
		await vi.advanceTimersByTimeAsync(10_000)
		expect(boxView().props()).toEqual({ overview: waiting(1), offline: true })
		await vi.advanceTimersByTimeAsync(20_000)
		expect(boxView().props()).toEqual({ overview: NOBODY, offline: false })
	})

	it('is asked for at once when Atender says it is old, and an answer already on its way is dropped', async () => {
		let late
		box.boxes.mockReturnValueOnce(new Promise((resolve) => {
			late = resolve
		})).mockResolvedValueOnce(waiting(4))
		open()
		boxView().vm.$emit('refresh')
		await settle()
		late(waiting(9))
		await settle()
		expect(box.boxes).toHaveBeenCalledTimes(2)
		expect(counter().text()).toMatch(/^4/)
	})
})
