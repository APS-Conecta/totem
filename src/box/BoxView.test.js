import { mount } from '@vue/test-utils'
// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BoxView from './BoxView.vue'
import { box } from '../api.js'

// Only the network boundary is replaced; messageFrom stays real.
vi.mock('../api.js', async (importOriginal) => ({
	...(await importOriginal()),
	box: { state: vi.fn(), act: vi.fn() },
	warnError: vi.fn(),
}))

const queued = (id, label, preferente, waitedMinutes) => ({ id, label, servicio: 'Farmacia', color: '#1e88e5', preferente, waitedMinutes })
// What GET /console/boxes returns, which the staff app hands down.
const OVERVIEW = {
	servicios: [
		{ id: 1, name: 'Farmacia', color: '#1e88e5', waiting: 7, longestMinutes: 25, next: [queued(9, 'FAR-G-002', false, 12), queued(8, 'FAR-P-004', true, 25)] },
		{ id: 5, name: 'Vacunatorio', color: '#1b7f4b', waiting: 0, longestMinutes: 0, next: [] },
	],
	boxes: [
		{ id: 3, name: 'Box 3', servicioIds: [1, 5], holds: null },
		{ id: 4, name: 'Box 4', servicioIds: [5], holds: 'VAC-G-001' },
	],
}
// What GET /console/{id}/state returns for `box`.
const STATE_BOXES = [
	{ id: 3, name: 'Box 3', servicios: ['Farmacia', 'Toma de Muestras'] },
	{ id: 4, name: 'Box 4', servicios: ['Vacunatorio'] },
]

let wrapper

/** Let pending promises and zero-delay timers settle. */
const settle = () => vi.advanceTimersByTimeAsync(0)
/** The text a person reads, whitespace collapsed. */
const seen = () => wrapper.text().replace(/\s+/g, ' ')

beforeEach(() => {
	// Nextcloud's page shell provides this; NcContent teleports its skip links into it.
	document.body.innerHTML = '<div id="skip-actions"></div>'
	vi.useFakeTimers()
	vi.setSystemTime(new Date('2026-03-02T10:00:00Z'))
	localStorage.clear()
	box.state.mockReset()
	box.act.mockReset()
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = undefined
	vi.useRealTimers()
})

async function open(props = {}) {
	wrapper = mount(BoxView, { attachTo: document.body, props: { overview: OVERVIEW, ...props } })
	await settle()
	return wrapper
}

const tiles = () => wrapper.findAll('article')
const tile = (name) => tiles().find((t) => t.find('h3').text() === name)
const picking = () => wrapper.find('h2').exists() && wrapper.find('h2').text() === 'Elige tu ventanilla'

describe('choosing a ventanilla', () => {
	it('shows one tile per unidad, each ventanilla once under its own, with «Libre» or the turno it holds', async () => {
		await open()
		expect(picking()).toBe(true)
		expect(tiles().map((t) => [t.find('h3').text(), t.findAll('button').map((b) => b.text().replace(/\s+/g, ' '))])).toEqual([
			['Farmacia', ['Box 3 Libre']],
			['Vacunatorio', ['Box 4 Atiende VAC-G-001']],
		])
	})

	it('says how many wait and the longest wait, and lists the next turnos in the server\'s order, the first marked', async () => {
		await open()
		expect(tile('Farmacia').findAll('dd').map((d) => d.text())).toEqual(['7', '25 min'])
		expect(tile('Farmacia').findAll('li').map((li) => li.text().replace(/\s+/g, ' '))).toEqual(['GFAR-G-002SIGUIENTE12 min', 'PFAR-P-00425 min'])
		expect(tile('Vacunatorio').findAll('dd').map((d) => d.text())).toEqual(['0', '0 min'])
		expect(tile('Vacunatorio').text()).toContain('No hay turnos en espera.')
	})

	it('writes the name of the unidad on its colour in the text colour that can be read', async () => {
		await open()
		expect(tile('Vacunatorio').find('header').attributes('style')).toBe('background: rgb(27, 127, 75); color: rgb(255, 255, 255);')
	})

	it('claims nothing before the first answer', async () => {
		await open({ overview: null })
		expect(wrapper.find('h2').exists()).toBe(false)
		expect(tiles()).toHaveLength(0)
	})

	it('says so while the server cannot be reached, with the last answer in view', async () => {
		await open({ offline: true })
		expect(seen()).toContain('Sin conexión con el servidor. Reintentando…')
		expect(tiles()).toHaveLength(2)
	})
})

const NEXT = { id: 42, label: 'FAR-P-015', servicio: 'Farmacia', color: '#1e88e5', preferente: true, waitedMinutes: 3 }

/** A server state with nothing held, overridable per test. */
function idle(extra = {}) {
	return {
		box: STATE_BOXES[0],
		current: null,
		waiting: [],
		next: null,
		why: 'No hay turnos en espera en las unidades de esta ventanilla.',
		atendidos: 0,
		noShow: 0,
		skipped: [],
		last: [],
		...extra,
	}
}

const row = (id, label, preferente, waitedMinutes, color = '#1e88e5') => ({ id, label, servicio: 'Farmacia', color, preferente, waitedMinutes })
const QUEUE = [row(42, 'FAR-P-015', true, 12), row(43, 'MUE-G-007', false, 7, '#e53935'), row(44, 'FAR-G-020', false, 0)]
/** Each row's cells read left to right (flex cells are separate elements, not a sentence). */
const rows = () => wrapper.findAll('li').map((li) => [...li.element.children].map((cell) => cell.textContent.trim()).filter(Boolean).join(' '))

/** The turno the ventanilla holds or calls next, line by line, in the live region that announces it. */
const turno = () => wrapper.findAll('[role="status"] header > span, [role="status"] .totem-box__num, [role="status"] p').map((line) => line.text().replace(/\s+/g, ' '))
const button = (name) => wrapper.findAll('button').find((b) => b.text() === name)
const press = (name) => wrapper.findAll('article button').find((b) => b.text().startsWith(name)).trigger('click')

async function choose(label = 'Box 3') {
	await open()
	await press(label)
	await settle()
}

describe('the ventanilla chosen', () => {
	it('shows the header with the box and its servicios, reading its state', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		expect(box.state).toHaveBeenCalledWith(3)
		expect(wrapper.find('h2').text()).toBe('Box 3')
		expect(seen()).toContain('Farmacia, Toma de Muestras')
		expect(tiles()).toHaveLength(0)
	})

	it('shows the box name at once and adds its servicios when the state arrives (the overview carries ids only)', async () => {
		let answer
		box.state.mockReturnValue(new Promise((resolve) => {
			answer = resolve
		}))
		await choose()
		expect(wrapper.find('h2').text()).toBe('Box 3')
		expect(wrapper.text()).not.toContain('Farmacia')

		answer(idle())
		await settle()
		expect(seen()).toContain('Farmacia, Toma de Muestras')
	})

	it('remembers the choice in localStorage', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		expect(localStorage.getItem('totem.box')).toBe('3')
	})
})

describe('restoring the remembered box', () => {
	it('opens straight on the stored box when it still exists', async () => {
		localStorage.setItem('totem.box', '4')
		box.state.mockResolvedValue(idle({ box: STATE_BOXES[1] }))
		await open()
		expect(box.state).toHaveBeenCalledWith(4)
		expect(wrapper.find('h2').text()).toBe('Box 4')
		expect(seen()).toContain('Vacunatorio')
	})

	it('falls back to the picker when the stored box is gone', async () => {
		localStorage.setItem('totem.box', '99')
		await open()
		expect(box.state).not.toHaveBeenCalled()
		expect(picking()).toBe(true)
	})

	it('opens on it when the overview arrives after the page', async () => {
		localStorage.setItem('totem.box', '4')
		box.state.mockResolvedValue(idle({ box: STATE_BOXES[1] }))
		await open({ overview: null })
		await wrapper.setProps({ overview: OVERVIEW })
		await settle()
		expect(wrapper.find('h2').text()).toBe('Box 4')
	})

	it('returns to the choice when the ventanilla is deleted while it is open, and stops reading its state', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		await wrapper.setProps({ overview: { ...OVERVIEW, boxes: [OVERVIEW.boxes[1]] } })
		expect(picking()).toBe(true)
		const calls = box.state.mock.calls.length
		await vi.advanceTimersByTimeAsync(9000)
		expect(box.state).toHaveBeenCalledTimes(calls)
	})

	it('stays at the choice a person asked for when the next overview arrives', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		await button('Cambiar ventanilla').trigger('click')
		await wrapper.setProps({ overview: { ...OVERVIEW } })
		expect(picking()).toBe(true)
	})

	it('works when storage throws', async () => {
		// Only this page's key is blocked: Nextcloud's own components keep their storage.
		const blocking = (original) => function(key, ...rest) {
			if (key === 'totem.box') {
				throw new Error('blocked')
			}
			return original.call(this, key, ...rest)
		}
		const realGet = window.Storage.prototype.getItem
		const realSet = window.Storage.prototype.setItem
		const get = vi.spyOn(window.Storage.prototype, 'getItem').mockImplementation(blocking(realGet))
		const set = vi.spyOn(window.Storage.prototype, 'setItem').mockImplementation(blocking(realSet))
		try {
			box.state.mockResolvedValue(idle())
			await choose()
			expect(wrapper.find('h2').text()).toBe('Box 3')
		} finally {
			get.mockRestore()
			set.mockRestore()
		}
	})
})

describe('the overview', () => {
	it('is asked for again after an action and on the way back to the choice, so neither shows an old queue', async () => {
		box.state.mockResolvedValue(idle({ next: NEXT }))
		box.act.mockResolvedValue(idle({ current: called() }))
		await choose()
		expect(wrapper.emitted('refresh')).toBeUndefined()
		await button('Llamar siguiente').trigger('click')
		await settle()
		expect(wrapper.emitted('refresh')).toHaveLength(1)
		await button('Cambiar ventanilla').trigger('click')
		expect(wrapper.emitted('refresh')).toHaveLength(2)
	})
})

describe('Cambiar ventanilla', () => {
	it('returns to the picker and stops reading the state', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		await button('Cambiar ventanilla').trigger('click')
		expect(picking()).toBe(true)
		const calls = box.state.mock.calls.length
		await vi.advanceTimersByTimeAsync(9000)
		expect(box.state).toHaveBeenCalledTimes(calls)
	})
})

const unixNow = () => Math.floor(Date.now() / 1000)
function called(extra = {}) {
	return {
		id: 41,
		label: 'FAR-P-014',
		servicio: 'Farmacia',
		color: '#1e88e5',
		preferente: false,
		estado: 'called',
		since: unixNow() - 5,
		...extra,
	}
}

describe('the turno', () => {
	it('shows the one held on its unidad\'s colour, with a Llamado clock that keeps counting', async () => {
		box.state.mockResolvedValue(idle({ current: called() }))
		await choose()
		expect(turno()).toEqual(['Llamado', '00:05', 'FAR-P-014', 'Farmacia · Atención general'])
		expect(wrapper.find('[role="status"] header').attributes('style')).toBe('background: rgb(30, 136, 229); color: rgb(19, 32, 43);')
		await vi.advanceTimersByTimeAsync(60000)
		expect(wrapper.find('[role="timer"]').text()).toBe('01:05')
	})

	it('marks the atención preferente and counts En atención once in service', async () => {
		box.state.mockResolvedValue(idle({ current: called({ preferente: true, estado: 'in_service', since: unixNow() - 123 }) }))
		await choose()
		expect(turno()).toEqual(['En atención', '02:03', 'FAR-P-014', 'Farmacia · Atención preferente'])
	})

	it('shows the server\'s next one, how long it has waited and why, while none is held', async () => {
		box.state.mockResolvedValue(idle({ next: NEXT, waiting: [NEXT], why: 'toca atención preferente.' }))
		await choose()
		expect(turno()).toEqual(['Siguiente', 'FAR-P-015', 'Farmacia · Atención preferente · Espera hace 3 min', 'Por qué: toca atención preferente.'])
		expect(wrapper.find('[role="timer"]').exists()).toBe(false)
	})

	it('says so when nobody waits, on the colour of the ventanilla\'s own unidad', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		expect(turno()).toEqual(['Sin turnos', 'No hay turnos en espera en las unidades de esta ventanilla.'])
		expect(wrapper.find('[role="status"] header').attributes('style')).toBe('background: rgb(30, 136, 229); color: rgb(19, 32, 43);')
	})

	it('has no colour for a ventanilla without unidades', async () => {
		box.state.mockResolvedValue(idle())
		localStorage.setItem('totem.box', '3')
		await open({ overview: { ...OVERVIEW, boxes: [{ ...OVERVIEW.boxes[0], servicioIds: [] }] } })
		expect(turno()).toContain('Sin turnos')
		expect(wrapper.find('[role="status"] header').attributes('style')).toBeUndefined()
	})
})

describe('the day\'s figures and the last turnos', () => {
	const figures = () => wrapper.findAll('dl > div').map((d) => [d.find('dt').text(), d.find('dd').text()])

	it('counts who waits, the longest wait and what the ventanilla closed today', async () => {
		box.state.mockResolvedValue(idle({ next: QUEUE[0], waiting: QUEUE, atendidos: 14, noShow: 2 }))
		await choose()
		expect(figures()).toEqual([['En espera', '3'], ['Espera más larga', '12 min'], ['Atendidos hoy', '14'], ['No se presentó', '2']])
	})

	it('waits 0 min when nobody waits', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		expect(figures()[1]).toEqual(['Espera más larga', '0 min'])
	})

	it('lists the last turnos and how each ended, in the server\'s order', async () => {
		box.state.mockResolvedValue(idle({ last: [{ id: 8, label: 'FAR-G-004', estado: 'no_show' }, { id: 7, label: 'FAR-P-003', estado: 'completed' }] }))
		await choose()
		expect(wrapper.findAll('.totem-box__last li').map((li) => li.text().replace(/\s+/g, ' '))).toEqual(['FAR-G-004 No se presentó', 'FAR-P-003 Atendido'])
	})
})

describe('before the first state arrives', () => {
	it('claims nothing about the turno', async () => {
		box.state.mockReturnValue(new Promise(() => {}))
		await choose()
		expect(wrapper.find('[role="status"]').exists()).toBe(false)
		expect(wrapper.find('dl').exists()).toBe(false)
		expect(seen()).toContain('Box 3')
	})
})

const isDisabled = (name) => button(name).attributes('disabled') !== undefined

describe('the buttons follow the state', () => {
	it('offers Llamar siguiente when idle with someone waiting', async () => {
		box.state.mockResolvedValue(idle({ next: NEXT, waiting: [NEXT] }))
		await choose()
		expect(isDisabled('Llamar siguiente')).toBe(false)
		expect(isDisabled('Llamar de nuevo')).toBe(true)
		expect(isDisabled('No se presentó')).toBe(true)
	})

	it('turns the primary into a disabled No hay turnos en espera when the queue is empty', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		expect(button('Llamar siguiente')).toBeUndefined()
		expect(isDisabled('No hay turnos en espera')).toBe(true)
	})

	it('offers Iniciar atención and both secondaries once called', async () => {
		box.state.mockResolvedValue(idle({ current: called() }))
		await choose()
		expect(isDisabled('Iniciar atención')).toBe(false)
		expect(isDisabled('Llamar de nuevo')).toBe(false)
		expect(isDisabled('No se presentó')).toBe(false)
	})

	it('offers Finalizar atención, with the secondaries off, while in service', async () => {
		box.state.mockResolvedValue(idle({ current: called({ estado: 'in_service' }) }))
		await choose()
		expect(isDisabled('Finalizar atención')).toBe(false)
		expect(isDisabled('Llamar de nuevo')).toBe(true)
		expect(isDisabled('No se presentó')).toBe(true)
		expect(button('Finalizar atención').classes()).toContain('button-vue--success')
	})
})

const SKIPPED = { id: 41, label: 'FAR-P-014', servicio: 'Farmacia', color: '#1e88e5', preferente: false, skippedMinutes: 8 }

describe('pressing a button', () => {
	it.each([
		['Llamar siguiente', 'call', idle({ next: NEXT }), idle({ current: called({ label: 'FAR-P-015' }), next: null })],
		['Iniciar atención', 'start', idle({ current: called() }), idle({ current: called({ estado: 'in_service' }) })],
		['Finalizar atención', 'finish', idle({ current: called({ estado: 'in_service' }) }), idle({ why: 'Nadie más espera.' })],
		['Llamar de nuevo', 'recall', idle({ current: called() }), idle({ current: called({ since: unixNow() }) })],
		['No se presentó', 'absent', idle({ current: called() }), idle({ why: 'Ausente registrado.' })],
		['Saltar', 'skip', idle({ current: called() }), idle({ skipped: [SKIPPED], why: 'Nadie más espera.' }), { turnoId: 41 }],
		['Saltar', 'skip', idle({ next: NEXT }), idle({ skipped: [{ ...SKIPPED, id: 42 }], why: 'Nadie más espera.' }), { turnoId: 42 }],
	])('%s asks the server for %s and shows the answer', async (label, action, before, after, body) => {
		box.state.mockResolvedValue(before)
		box.act.mockResolvedValue(after)
		await choose()
		await button(label).trigger('click')
		await settle()
		expect(box.act).toHaveBeenCalledWith(3, action, body)
		const shown = after.current ? after.current.label : after.why
		expect(seen()).toContain(shown)
	})

	it('disables every button while a request is in flight', async () => {
		let answer
		box.state.mockResolvedValue(idle({ current: called() }))
		box.act.mockReturnValue(new Promise((resolve) => {
			answer = resolve
		}))
		await choose()
		await button('Iniciar atención').trigger('click')
		expect(isDisabled('Iniciar atención')).toBe(true)
		expect(isDisabled('Llamar de nuevo')).toBe(true)
		expect(isDisabled('No se presentó')).toBe(true)
		expect(wrapper.findAll('button').filter((b) => b.find('.loading-icon').exists()).map((b) => b.text())).toEqual(['Iniciar atención'])
		await button('Iniciar atención').trigger('click')
		expect(box.act).toHaveBeenCalledTimes(1)
		answer(idle({ current: called({ estado: 'in_service' }) }))
		await settle()
		expect(isDisabled('Finalizar atención')).toBe(false)
		expect(wrapper.find('.loading-icon').exists()).toBe(false)
	})
})

const refusal = (message) => Object.assign(new Error('Request failed'), { response: { status: 422, data: { message } } })

describe('a refusal', () => {
	it('shows the server sentence as an alert and re-reads the state', async () => {
		box.state.mockResolvedValueOnce(idle({ next: NEXT }))
		box.act.mockRejectedValue(refusal('Ese turno ya fue llamado por otro box.'))
		await choose()
		box.state.mockResolvedValue(idle({ why: 'Otro box se llevó el turno.' }))
		await button('Llamar siguiente').trigger('click')
		await settle()
		expect(wrapper.find('[role="alert"]').text()).toBe('Ese turno ya fue llamado por otro box.')
		expect(box.state).toHaveBeenCalledTimes(2)
		expect(seen()).toContain('Otro box se llevó el turno.')
	})

	it('clears the alert on the next successful press', async () => {
		box.state.mockResolvedValue(idle({ next: NEXT }))
		box.act.mockRejectedValueOnce(refusal('Ya no hay turnos.'))
		await choose()
		await button('Llamar siguiente').trigger('click')
		await settle()
		expect(wrapper.find('[role="alert"]').exists()).toBe(true)
		box.act.mockResolvedValue(idle({ current: called() }))
		await button('Llamar siguiente').trigger('click')
		await settle()
		expect(wrapper.find('[role="alert"]').exists()).toBe(false)
	})

	it('says something readable when the server cannot be reached at all', async () => {
		box.state.mockResolvedValue(idle({ next: NEXT }))
		box.act.mockRejectedValue(new Error('Network Error'))
		await choose()
		await button('Llamar siguiente').trigger('click')
		await settle()
		expect(wrapper.find('[role="alert"]').text()).toBe('No se pudo completar la acción. Inténtalo de nuevo.')
		expect(isDisabled('Llamar siguiente')).toBe(false)
	})
})

describe('the waiting list', () => {
	it('lists the whole queue in the page, oldest first, with its kind and minutes waited, and no sidebar', async () => {
		box.state.mockResolvedValue(idle({ next: QUEUE[0], waiting: QUEUE }))
		await choose()
		expect(rows()).toEqual([
			'P FAR-P-015 SIGUIENTE 12 min',
			'G MUE-G-007 7 min',
			'G FAR-G-020 0 min',
		])
		expect(seen()).toContain('1 preferente · 2 general')
		expect(wrapper.find('aside').exists()).toBe(false)
	})

	it('tells preferente from general by the marker and keeps the servicio color', async () => {
		box.state.mockResolvedValue(idle({ next: QUEUE[0], waiting: QUEUE }))
		await choose()
		const items = wrapper.findAll('li')
		expect(items[0].find('[data-kind="P"]').exists()).toBe(true)
		expect(items[1].find('[data-kind="G"]').exists()).toBe(true)
		expect(items[1].find('.totem-waiting__dot').attributes('style')).toContain('background: rgb(229, 57, 53)')
	})

	it('drops SIGUIENTE while a turno is held', async () => {
		box.state.mockResolvedValue(idle({ current: called(), waiting: QUEUE }))
		await choose()
		expect(seen()).not.toContain('SIGUIENTE')
	})

	it('explains the P and G markers', async () => {
		box.state.mockResolvedValue(idle({ next: QUEUE[0], waiting: QUEUE }))
		await choose()
		expect(seen()).toContain('P atención preferente · G atención general')
	})

	it('says so when nobody waits', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		expect(seen()).toContain('No hay turnos en espera.')
		expect(rows()).toEqual([])
	})

	it('keeps listing the queue as the poll brings new turnos', async () => {
		box.state.mockResolvedValueOnce(idle({ next: QUEUE[0], waiting: QUEUE }))
		await choose()
		box.state.mockResolvedValue(idle({ next: QUEUE[0], waiting: [...QUEUE, row(45, 'FAR-G-021', false, 1)] }))

		await vi.advanceTimersByTimeAsync(3000)

		expect(rows()).toHaveLength(4)
	})
})

describe('the skipped turnos', () => {
	it('lists each with how long ago it was skipped, in the server\'s order', async () => {
		box.state.mockResolvedValue(idle({ skipped: [SKIPPED, { ...SKIPPED, id: 44, label: 'FAR-G-020', skippedMinutes: 0 }] }))
		await choose()
		expect(wrapper.findAll('.totem-box__skipped li').map((li) => li.text().replace(/\s+/g, ' '))).toEqual(['FAR-P-014 Saltado hace 8 min Llamar', 'FAR-G-020 Saltado hace 0 min Llamar'])
	})
})

describe('the connection', () => {
	it('keeps the last state in view with a note while the poll fails, and clears it on recovery', async () => {
		box.state.mockResolvedValueOnce(idle({ current: called() }))
		await choose()
		box.state.mockRejectedValue(new Error('Network Error'))
		await vi.advanceTimersByTimeAsync(3000)
		expect(seen()).toContain('Sin conexión con el servidor. Reintentando…')
		expect(seen()).toContain('FAR-P-014')
		box.state.mockResolvedValue(idle({ current: called() }))
		await vi.advanceTimersByTimeAsync(10000)
		expect(seen()).not.toContain('Sin conexión')
	})

	it('polls the state every 3 seconds', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		expect(box.state).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(3000)
		expect(box.state).toHaveBeenCalledTimes(2)
		await vi.advanceTimersByTimeAsync(3000)
		expect(box.state).toHaveBeenCalledTimes(3)
	})

	it('stops polling when the page goes away', async () => {
		box.state.mockResolvedValue(idle())
		await choose()
		wrapper.unmount()
		wrapper = undefined
		await vi.advanceTimersByTimeAsync(9000)
		expect(box.state).toHaveBeenCalledTimes(1)
	})
})

describe('leaving a box', () => {
	it('does not carry a refusal over to the next box', async () => {
		box.state.mockResolvedValue(idle({ next: NEXT }))
		box.act.mockRejectedValue(refusal('Ya no hay turnos.'))
		await choose()
		await button('Llamar siguiente').trigger('click')
		await settle()
		await button('Cambiar ventanilla').trigger('click')
		await press('Box 4')
		await settle()
		expect(wrapper.find('[role="alert"]').exists()).toBe(false)
	})
})

describe('changing box while a request is in flight', () => {
	it('ignores the late answer and leaves the next box usable', async () => {
		let answer
		box.state.mockResolvedValueOnce(idle({ next: NEXT }))
		box.act.mockReturnValue(new Promise((resolve) => {
			answer = resolve
		}))
		await choose()
		await button('Llamar siguiente').trigger('click')
		await button('Cambiar ventanilla').trigger('click')
		box.state.mockResolvedValue(idle({ box: STATE_BOXES[1], why: 'Nada en espera en Box 4.' }))
		await press('Box 4')
		await settle()
		answer(idle({ current: called({ label: 'FAR-P-099' }) }))
		await settle()
		expect(seen()).toContain('Nada en espera en Box 4.')
		expect(seen()).not.toContain('FAR-P-099')
		expect(isDisabled('No hay turnos en espera')).toBe(true)
	})
})
