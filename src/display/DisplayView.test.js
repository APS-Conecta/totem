// @vitest-environment jsdom
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DisplayView from './DisplayView.vue'
import { stubLayout } from '../totem/test-helpers.js'

vi.mock('@nextcloud/initial-state', () => ({ loadState: (app, key) => ({ slug: 'sala_farmacia', establishment: 'CESFAM Ejemplo' })[key] }))
vi.mock('../api.js', () => ({ readFeed: vi.fn(), warnError: vi.fn(), messageFrom: vi.fn() }))
vi.mock('../lib/announce.js', async (importOriginal) => ({ ...(await importOriginal()), announce: vi.fn(() => Promise.resolve()), warmUp: vi.fn() }))
vi.mock('../lib/chime.js', () => ({ audioReady: vi.fn(() => true), playChime: vi.fn(), unlockAudio: vi.fn(() => Promise.resolve()) }))

import { readFeed } from '../api.js'
import { announce, warmUp } from '../lib/announce.js'
import { audioReady, unlockAudio } from '../lib/chime.js'

const pantalla = { name: 'Sala Farmacia', volume: 80, voice: 'mujer' }
const DAY = '2026-10-26'
const NEXT_DAY = '2026-10-27'
function llamado(id, label, box = 'Box 2', extra = {}) {
	return {
		id,
		label,
		spoken: `Turno ${label}. Dirígete a ${box}.`,
		servicio: 'Farmacia',
		color: '#0b6e69',
		preferente: label.includes('-P-'),
		box,
		boxServicio: null,
		calledAt: 1000 + id,
		...extra,
	}
}
const MISSING = 'Esta pantalla no existe. Revisa la dirección en Tótem, Pantallas.'
const OFFLINE = 'Sin conexión'
const refusal = (status, data) => Object.assign(new Error('refused'), { response: { status, data } })
const NO_PANTALLA = { message: 'Esa pantalla no existe.' }
const feed = (llamados, cursor = llamados.at(-1)?.id ?? 0, day = DAY) => ({ pantalla, day, llamados, cursor })

async function open(first) {
	readFeed.mockResolvedValueOnce(first)
	const wrapper = mount(DisplayView)
	await flushPromises()
	return wrapper
}
async function next(data) {
	readFeed.mockResolvedValueOnce(data)
	await vi.advanceTimersByTimeAsync(2000)
	await flushPromises()
}

stubLayout()
enableAutoUnmount(afterEach)

describe('DisplayView', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		vi.clearAllMocks()
		audioReady.mockReturnValue(true)
	})
	afterEach(() => vi.useRealTimers())

	it('says whose it is, the date and the time, which it keeps', async () => {
		vi.setSystemTime(new Date(2026, 11, 26, 10, 24, 50))
		const wrapper = await open(feed([], 0))

		const head = wrapper.get('.d-top')
		expect(head.text()).toContain('CESFAM Ejemplo')
		expect(head.text()).toContain('sábado, 26 de diciembre')
		expect(head.text()).toContain('10:24')
		await vi.advanceTimersByTimeAsync(20000)
		expect(head.text()).toContain('10:25')
	})

	it('says what to do before the first call of the day, with no empty list', async () => {
		const wrapper = await open(feed([], 0))

		const card = wrapper.get('[role="status"]')
		expect(card.get('h2').text()).toBe('Espera aquí tu llamado')
		expect(card.findAll('li').map((step) => step.text())).toEqual(['Ten tu ticket a mano', 'Escucha el aviso', 'Ve a tu ventanilla'])
		expect(card.findAll('svg')).toHaveLength(3)
		expect(wrapper.text()).not.toContain('Últimos llamados')
	})

	it('shows the latest call in three bands: unidad on its color, label and ventanilla', async () => {
		const wrapper = await open(feed([llamado(1, 'MUE-G-005', 'Box 5'), llamado(2, 'FAR-P-012')]))

		const [unidad, number, place, ...rest] = wrapper.get('[role="status"]').element.children
		expect(rest).toEqual([])
		expect(unidad.textContent).toBe('FarmaciaPreferente')
		expect(unidad.getAttribute('style')).toContain('background: rgb(11, 110, 105)')
		expect(number.textContent).toBe('FAR-P-012')
		expect(place.textContent.trim()).toBe('Box 2')
	})

	it('has no word of preferente on a general call', async () => {
		const wrapper = await open(feed([llamado(1, 'FAR-G-012')]))

		expect(wrapper.get('[role="status"]').text()).toContain('FAR-G-012')
		expect(wrapper.text()).not.toContain('Preferente')
	})

	it('names the ventanilla\'s own unidad when it helps another, large and in the list', async () => {
		const helping = { boxServicio: 'Sector Luna' }
		const wrapper = await open(feed([llamado(1, 'FAR-G-001', 'Box 1', helping), llamado(2, 'FAR-G-002', 'Box 1', helping)]))

		expect(wrapper.get('[role="status"]').text()).toContain('Farmacia')
		expect(wrapper.get('.d-to').text()).toBe('Box 1Sector Luna')
		expect(wrapper.get('.d-row').text()).toBe('FAR-G-001Box 1Sector Luna')
	})

	it('lists the earlier calls newest first under "Últimos llamados", one row per turno', async () => {
		const wrapper = await open(feed([llamado(1, 'MUE-G-005', 'Box 5'), llamado(2, 'FAR-G-029', 'Box 2'), llamado(3, 'FAR-P-011', 'Box 3'), llamado(4, 'FAR-P-012', 'Box 2')]))

		const rows = wrapper.findAll('.d-row').map((r) => r.text())
		expect(wrapper.text()).toContain('Últimos llamados')
		expect(rows).toEqual(['FAR-P-011Box 3Farmacia', 'FAR-G-029Box 2Farmacia', 'MUE-G-005Box 5Farmacia'])
	})

	it('a repeated call of a turno moves it to the card and does not add another row', async () => {
		const wrapper = await open(feed([llamado(1, 'MUE-G-005', 'Box 5'), llamado(2, 'FAR-P-012', 'Box 2')]))
		await next(feed([llamado(3, 'MUE-G-005', 'Box 5')]))

		expect(wrapper.get('[role="status"]').text()).toContain('MUE-G-005')
		expect(wrapper.findAll('.d-row').map((r) => r.text())).toEqual(['FAR-P-012Box 2Farmacia'])
	})

	it('keeps six rows at most', async () => {
		const llamados = Array.from({ length: 10 }, (_, i) => llamado(i + 1, `FAR-G-${String(i + 1).padStart(3, '0')}`))
		const wrapper = await open(feed(llamados))

		expect(wrapper.findAll('.d-row')).toHaveLength(6)
	})

	it('does not announce the calls it finds when it first opens (a reload must not repeat the day)', async () => {
		await open(feed([llamado(1, 'FAR-P-012')]))

		expect(announce).not.toHaveBeenCalled()
	})

	it('announces each new call with its spoken phrase and the pantalla sound settings, in order', async () => {
		await open(feed([llamado(1, 'FAR-P-012')]))
		await next(feed([llamado(2, 'FAR-P-013'), llamado(3, 'MUE-G-006', 'Box 5')]))

		expect(announce).toHaveBeenCalledTimes(2)
		expect(announce).toHaveBeenNthCalledWith(1, { text: 'Turno FAR-P-013. Dirígete a Box 2.', volume: 80, voice: 'mujer' })
		expect(announce).toHaveBeenNthCalledWith(2, { text: 'Turno MUE-G-006. Dirígete a Box 5.', volume: 80, voice: 'mujer' })
	})

	it.each(['mujer', 'off'])('shows the calls that arrive while the sound is blocked without announcing them, then announces the next one at once (voice %s)', async (voice) => {
		audioReady.mockReturnValue(false)
		const wrapper = await open({ ...feed([llamado(1, 'FAR-G-001')]), pantalla: { ...pantalla, voice } })
		await next({ ...feed([llamado(2, 'FAR-G-002'), llamado(3, 'FAR-G-003'), llamado(4, 'FAR-G-004')]), pantalla: { ...pantalla, voice } })

		const card = wrapper.get('[role="status"]')
		expect(card.text()).toContain('FAR-G-004')
		expect(wrapper.findAll('.d-row').map((r) => r.text())).toEqual(['FAR-G-003Box 2Farmacia', 'FAR-G-002Box 2Farmacia', 'FAR-G-001Box 2Farmacia'])
		expect(card.classes()).toContain('pulse')
		expect(announce).not.toHaveBeenCalled()

		audioReady.mockReturnValue(true)
		await next({ ...feed([llamado(5, 'FAR-G-005')]), pantalla: { ...pantalla, voice } })

		expect(announce).toHaveBeenCalledTimes(1)
		expect(announce).toHaveBeenCalledWith({ text: 'Turno FAR-G-005. Dirígete a Box 2.', volume: 80, voice })
	})

	it('warms the voice up as soon as it knows the pantalla, so the first call is not slowed by loading the model', async () => {
		await open(feed([]))

		expect(warmUp).toHaveBeenCalledTimes(1)
		expect(warmUp).toHaveBeenCalledWith('mujer')
	})

	it('warms nothing up for a pantalla without sound', async () => {
		await open({ ...feed([]), pantalla: { ...pantalla, volume: 0 } })

		expect(warmUp).not.toHaveBeenCalled()
	})

	it.each([
		['a voice chosen after the page opened', { voice: 'off' }, { voice: 'mujer' }, 'mujer'],
		['a change to the other voice', { voice: 'mujer' }, { voice: 'hombre' }, 'hombre'],
		['sound turned on after the page opened', { volume: 0 }, { volume: 80 }, 'mujer'],
	])('warms up %s on the answer that names it', async (_, before, after, voice) => {
		await open({ ...feed([]), pantalla: { ...pantalla, ...before } })
		warmUp.mockClear()
		await next({ ...feed([]), pantalla: { ...pantalla, ...after } })

		expect(warmUp).toHaveBeenCalledTimes(1)
		expect(warmUp).toHaveBeenCalledWith(voice)
	})

	it('warms a voice up once while the pantalla keeps it, however many answers name it', async () => {
		await open(feed([]))
		await next(feed([]))
		await next(feed([]))

		expect(warmUp).toHaveBeenCalledTimes(1)
	})

	it('asks only for what is new: the next poll starts after the cursor it was given', async () => {
		await open(feed([llamado(7, 'FAR-P-012')], 7))
		await next(feed([], 7))

		expect(readFeed).toHaveBeenNthCalledWith(1, 'sala_farmacia', 0)
		expect(readFeed).toHaveBeenNthCalledWith(2, 'sala_farmacia', 7)
	})

	it('pulses a frame for six seconds after a new call, then stops', async () => {
		const wrapper = await open(feed([llamado(1, 'FAR-P-012')]))
		expect(wrapper.get('[role="status"]').classes()).not.toContain('pulse')

		await next(feed([llamado(2, 'FAR-P-013')]))
		expect(wrapper.get('[role="status"]').classes()).toContain('pulse')

		// Another one meanwhile, 2 s later, has its own six seconds.
		await next(feed([llamado(3, 'FAR-P-014')]))
		await vi.advanceTimersByTimeAsync(5999)
		expect(wrapper.get('[role="status"]').classes()).toContain('pulse')
		await vi.advanceTimersByTimeAsync(1)
		expect(wrapper.get('[role="status"]').classes()).not.toContain('pulse')
	})

	it('says it lost the server and keeps showing the last call, then recovers by itself', async () => {
		const wrapper = await open(feed([llamado(1, 'FAR-P-012')]))
		readFeed.mockRejectedValueOnce(new Error('down'))
		await vi.advanceTimersByTimeAsync(2000)
		await flushPromises()

		expect(wrapper.text()).toContain(OFFLINE)
		expect(wrapper.get('[role="status"]').text()).toContain('FAR-P-012')

		readFeed.mockResolvedValueOnce(feed([], 1))
		await vi.advanceTimersByTimeAsync(4000)
		await flushPromises()
		expect(wrapper.text()).not.toContain(OFFLINE)
	})

	it('says that the pantalla does not exist when the feed answers 404, and shows it once it is created', async () => {
		readFeed.mockRejectedValueOnce(refusal(404, NO_PANTALLA))
		const wrapper = mount(DisplayView)
		await flushPromises()
		expect(wrapper.get('[role="status"]').text()).toBe(MISSING)
		expect(wrapper.text()).not.toContain(OFFLINE)

		readFeed.mockResolvedValueOnce(feed([llamado(1, 'FAR-P-012')]))
		await vi.advanceTimersByTimeAsync(4000)
		await flushPromises()
		expect(wrapper.get('[role="status"]').text()).toContain('FAR-P-012')
		expect(wrapper.text()).not.toContain(MISSING)
	})

	it('says what the last ask met when the cause changes while the feed fails', async () => {
		const wrapper = await open(feed([llamado(1, 'FAR-P-012')]))
		let wait = 2000
		for (const [error, shown, said] of [
			[refusal(500), 'FAR-P-012', [OFFLINE]],
			[refusal(404, NO_PANTALLA), MISSING, []],
			[refusal(404, '<!DOCTYPE html>'), 'FAR-P-012', [OFFLINE]],
			[new Error('down'), 'FAR-P-012', [OFFLINE]],
		]) {
			readFeed.mockRejectedValueOnce(error)
			await vi.advanceTimersByTimeAsync(wait)
			await flushPromises()
			wait *= 2
			expect(wrapper.findAll('.d-top strong').map((notice) => notice.text())).toEqual(said)
			expect(wrapper.get('[role="status"]').text()).toContain(shown)
		}
	})

	it('starts over when the feed names a new Día: no current call, no earlier calls, nothing announced', async () => {
		const wrapper = await open(feed([llamado(1, 'SOM-G-086'), llamado(2, 'SOM-G-087')]))
		await next(feed([], 2, NEXT_DAY))

		expect(wrapper.get('[role="status"]').text()).toContain('Espera aquí tu llamado')
		expect(wrapper.findAll('.d-row')).toHaveLength(0)
		expect(announce).not.toHaveBeenCalled()
	})

	it('after starting over, a call of the new Día shows large and is announced once', async () => {
		const wrapper = await open(feed([llamado(1, 'SOM-G-086'), llamado(2, 'SOM-G-087')]))
		await next(feed([], 2, NEXT_DAY))
		await next(feed([llamado(3, 'SOM-G-001')], 3, NEXT_DAY))

		expect(wrapper.get('[role="status"]').text()).toContain('SOM-G-001')
		expect(wrapper.findAll('.d-row')).toHaveLength(0)
		expect(announce).toHaveBeenCalledTimes(1)
		expect(announce).toHaveBeenCalledWith({ text: 'Turno SOM-G-001. Dirígete a Box 2.', volume: 80, voice: 'mujer' })
	})

	it('when an answer names a new Día and already carries calls, shows only those and announces them', async () => {
		const wrapper = await open(feed([llamado(1, 'SOM-G-086'), llamado(2, 'SOM-G-087')]))
		await next(feed([llamado(3, 'SOM-G-001')], 3, NEXT_DAY))

		expect(wrapper.get('[role="status"]').text()).toContain('SOM-G-001')
		expect(wrapper.findAll('.d-row')).toHaveLength(0)
		expect(announce).toHaveBeenCalledTimes(1)
		expect(announce).toHaveBeenCalledWith({ text: 'Turno SOM-G-001. Dirígete a Box 2.', volume: 80, voice: 'mujer' })
	})

	it('announces nothing when the sound stops after the page opened', async () => {
		const wrapper = await open(feed([llamado(1, 'FAR-G-001')]))
		await next(feed([llamado(2, 'FAR-G-002')]))
		expect(announce).toHaveBeenCalledTimes(1)

		audioReady.mockReturnValue(false)
		await next(feed([llamado(3, 'FAR-G-003')]))

		expect(wrapper.get('[role="status"]').text()).toContain('FAR-G-003')
		expect(announce).toHaveBeenCalledTimes(1)
	})

	it.each([
		['with sound', 80, 'mujer', true],
		['with no voice', 80, 'off', true],
		['with no sound', 0, 'mujer', true],
		['whose sound the browser blocks', 80, 'mujer', false],
	])('has no button and no word about sound on a pantalla %s', async (_, volume, voice, ready) => {
		audioReady.mockReturnValue(ready)
		const wrapper = await open({ ...feed([llamado(1, 'FAR-P-012')]), pantalla: { ...pantalla, volume, voice } })

		expect(wrapper.find('button').exists()).toBe(false)
		expect(wrapper.text()).toContain('FAR-P-012')
		expect(wrapper.text()).not.toMatch(/sonido|voz/i)
	})

	it('asks for its sound as it opens and on each touch or key, until it closes', async () => {
		const wrapper = await open(feed([]))
		expect(unlockAudio).toHaveBeenCalledTimes(1)

		window.dispatchEvent(new Event('pointerup'))
		expect(unlockAudio).toHaveBeenCalledTimes(2)
		window.dispatchEvent(new Event('keydown'))
		expect(unlockAudio).toHaveBeenCalledTimes(3)

		wrapper.unmount()
		window.dispatchEvent(new Event('pointerup'))
		window.dispatchEvent(new Event('keydown'))
		expect(unlockAudio).toHaveBeenCalledTimes(3)
	})
})
