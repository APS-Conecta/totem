// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TotemView from './TotemView.vue'
import { issueTurno, publicServicios } from '../api.js'
import { stubLayout } from './test-helpers.js'
import source from './TotemView.vue?raw'

// Only the network boundary is replaced; the error-shape helpers stay real.
vi.mock('../api.js', async (importOriginal) => ({
	...(await importOriginal()),
	publicServicios: vi.fn(),
	issueTurno: vi.fn(),
}))

const OPEN = { opens: '08:00', closes: '20:00', isOpen: true, waiting: 3 }
const FARMACIA = { id: 1, name: 'Farmacia', prefix: 'FAR', color: '#1b6ec2', ...OPEN }
const VACUNAS = { id: 2, name: 'Vacunatorio', prefix: 'VAC', color: '#f2b134', ...OPEN }

/** What the Nextcloud server puts in the page for loadState to read. */
function provideState(key, value) {
	const input = document.createElement('input')
	input.type = 'hidden'
	input.id = `initial-state-totem-${key}`
	input.value = window.btoa(JSON.stringify(value))
	document.body.append(input)
}

function provideEstablishment(name, { slug } = {}) {
	document.body.innerHTML = ''
	window._nc_initial_state = undefined
	if (name !== undefined) {
		provideState('establishment', name)
	}
	if (slug !== undefined) {
		provideState('slug', slug)
	}
}

async function mountTotem() {
	const wrapper = mount(TotemView, { attachTo: document.body })
	await flushPromises()
	return wrapper
}

/** What a button is called here: a servicio card by its name, an answer by its accessible name, any other by its text. */
const called = (b) => b.attributes('aria-label') ?? (b.find('.name').exists() ? b.find('.name') : b).text()
const buttons = (wrapper) => wrapper.findAll('button').map(called)
const button = (wrapper, text) => wrapper.findAll('button').find((b) => called(b) === text)
const pastDoubleTap = () => vi.advanceTimersByTimeAsync(500)

/** A fresh Tótem, on the question for Farmacia. */
async function openQuestion() {
	const wrapper = await mountTotem()
	await button(wrapper, 'Farmacia').trigger('click')
	return wrapper
}

/** Taps `text` ("Sí", "No", or the next patient's servicio card after a way home) once the double-tap window is over. */
async function answerQuestion(wrapper, text) {
	await pastDoubleTap()
	await button(wrapper, text).trigger('click')
}

/** How much of «Terminar» is left, from 1 to 0. */
const remaining = (wrapper) => Number(wrapper.find('.t-end .left').element.style.getPropertyValue('--left'))

const refusal = (status, message) => Object.assign(new Error('Request failed'), { response: { status, data: message ? { message } : {} } })

async function refused(error) {
	issueTurno.mockRejectedValue(error)
	const wrapper = await openQuestion()
	await answerQuestion(wrapper, 'No')
	await flushPromises()
	return wrapper
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
	vi.setSystemTime(new Date(2026, 9, 18, 14, 30, 0))
	vi.clearAllMocks()
	stubLayout()
	provideEstablishment(undefined)
	// Fresh objects each time, as the server's answer is: the view counts a turno taken here into its own list.
	publicServicios.mockImplementation(async () => [{ ...FARMACIA }, { ...VACUNAS }])
	window.print = vi.fn()
	vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
	vi.useRealTimers()
	document.body.innerHTML = ''
})

describe('home screen', () => {
	it('offers one card per servicio, with its prefix, name, turnos waiting and closing hour, under the instruction', async () => {
		publicServicios.mockResolvedValue([FARMACIA, { ...VACUNAS, waiting: 0, closes: '16:30' }])
		const wrapper = await mountTotem()

		expect(wrapper.find('h1').text()).toBe('Toca la unidad a la que vienes')
		expect(wrapper.findAll('.t-card').map((card) => card.findAll('.pre, .name, .facts > span').map((part) => part.text()))).toEqual([
			['FAR', 'Farmacia', '3 en espera', 'Hasta las 20:00'],
			['VAC', 'Vacunatorio', '0 en espera', 'Hasta las 16:30'],
		])
	})

	it('paints the prefix\'s block in its servicio color with a text color that can be read on it', async () => {
		const wrapper = await mountTotem()
		const [farmacia, vacunas] = wrapper.findAll('.t-card .pre')

		expect(farmacia.element.style.backgroundColor).toBe('rgb(27, 110, 194)')
		expect(farmacia.element.style.color).toBe('rgb(255, 255, 255)') // white on blue
		expect(vacunas.element.style.backgroundColor).toBe('rgb(242, 177, 52)')
		expect(vacunas.element.style.color).toBe('rgb(19, 32, 43)') // ink on gold
	})

	it('says a closed servicio\'s hours on a card without its color or its queue, that opens no question', async () => {
		publicServicios.mockResolvedValue([FARMACIA, { ...VACUNAS, isOpen: false }])
		const wrapper = await mountTotem()
		const [farmacia, vacunas] = wrapper.findAll('.t-card')

		expect(farmacia.text()).not.toContain('Cerrada')
		expect(vacunas.find('.facts').text()).toBe('Cerrada. Atiende de 08:00 a 20:00')
		expect(vacunas.element.disabled).toBe(true)
		expect(vacunas.find('.pre').element.style.backgroundColor).toBe('')

		await vacunas.trigger('click')
		expect(wrapper.find('.t-q').exists()).toBe(false)
	})

	it('shows the three steps with the first one lit', async () => {
		const wrapper = await mountTotem()
		const steps = wrapper.findAll('.t-head li')

		expect(steps.map((step) => step.text())).toEqual(['Elige tu unidad', 'Responde', 'Retira tu ticket'])
		expect(steps.map((step) => step.classes('on'))).toEqual([true, false, false])
		expect(steps.map((step) => step.attributes('aria-current'))).toEqual(['step', undefined, undefined])
	})
})

describe('the turnos waiting', () => {
	const waiting = (wrapper) => wrapper.findAll('.t-card').map((card) => card.find('.facts > span').text())
	const TURNO = { id: 41, label: 'FAR-G-001', servicio: 'Farmacia', preferente: false }
	const holdTheNextList = () => publicServicios.mockReturnValue(new Promise(() => {}))

	it('go up by one in the unidad of a turno taken here, before the list asked for then arrives', async () => {
		issueTurno.mockResolvedValue(TURNO)
		const wrapper = await openQuestion()
		holdTheNextList()
		await answerQuestion(wrapper, 'No')
		await flushPromises()
		await vi.advanceTimersByTimeAsync(8000)

		expect(waiting(wrapper)).toEqual(['4 en espera', '3 en espera'])
		expect(publicServicios).toHaveBeenCalledTimes(2)
	})

	it('go up in the list that arrived while the patient was on the question', async () => {
		issueTurno.mockResolvedValue(TURNO)
		const wrapper = await mountTotem()
		await vi.advanceTimersByTimeAsync(50000)
		await button(wrapper, 'Farmacia').trigger('click')
		publicServicios.mockResolvedValue([{ ...FARMACIA, waiting: 6 }, VACUNAS])
		await vi.advanceTimersByTimeAsync(10000)
		holdTheNextList()
		await button(wrapper, 'No').trigger('click')
		await flushPromises()
		await vi.advanceTimersByTimeAsync(8000)

		expect(waiting(wrapper)).toEqual(['7 en espera', '3 en espera'])
	})

	it('are the server\'s when its list arrives while the turno is being issued', async () => {
		let arrive
		issueTurno.mockReturnValue(new Promise((resolve) => (arrive = resolve)))
		const wrapper = await mountTotem()
		await vi.advanceTimersByTimeAsync(50000)
		await button(wrapper, 'Farmacia').trigger('click')
		await vi.advanceTimersByTimeAsync(8000)
		await button(wrapper, 'No').trigger('click')
		publicServicios.mockResolvedValue([{ ...FARMACIA, waiting: 4 }, VACUNAS])
		await vi.advanceTimersByTimeAsync(2000)
		arrive(TURNO)
		await flushPromises()
		await vi.advanceTimersByTimeAsync(8000)

		expect(waiting(wrapper)).toEqual(['4 en espera', '3 en espera'])
	})

	it('leave the ticket alone when the unidad left the list before the answer', async () => {
		issueTurno.mockResolvedValue(TURNO)
		const wrapper = await mountTotem()
		await vi.advanceTimersByTimeAsync(50000)
		await button(wrapper, 'Farmacia').trigger('click')
		publicServicios.mockResolvedValue([VACUNAS])
		await vi.advanceTimersByTimeAsync(10000)
		await button(wrapper, 'No').trigger('click')
		await flushPromises()

		expect(wrapper.find('main').text()).toContain('FAR-G-001')
		await vi.advanceTimersByTimeAsync(8000)
		expect(waiting(wrapper)).toEqual(['3 en espera'])
	})
})

describe('keeping the servicios fresh', () => {
	it('loads the servicios on mount and again every 60 seconds, showing the newest list', async () => {
		const wrapper = await mountTotem()
		expect(publicServicios).toHaveBeenCalledTimes(1)

		publicServicios.mockResolvedValue([VACUNAS])
		await vi.advanceTimersByTimeAsync(59999)
		expect(publicServicios).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(1)
		expect(publicServicios).toHaveBeenCalledTimes(2)
		expect(buttons(wrapper)).toEqual(['Vacunatorio'])
	})

	it('stops asking once the page is gone', async () => {
		const wrapper = await mountTotem()
		wrapper.unmount()

		await vi.advanceTimersByTimeAsync(180000)
		expect(publicServicios).toHaveBeenCalledTimes(1)
	})
})

describe('home header', () => {
	it('uses no <footer> element: Nextcloud\'s core CSS pins every one to the bottom of the window, out of the layout', async () => {
		const wrapper = await mountTotem()
		expect(wrapper.element.querySelector('footer')).toBeNull()
	})

	it('names the establishment the server provides', async () => {
		provideEstablishment('CESFAM Ejemplo')
		const wrapper = await mountTotem()

		expect(wrapper.find('.t-head').text()).toContain('CESFAM Ejemplo')
	})

	it('falls back to "CESFAM" when the server provides no name', async () => {
		const wrapper = await mountTotem()

		expect(wrapper.find('.t-head').text()).toContain('CESFAM')
	})

	it('shows a clock that follows the time of day', async () => {
		const wrapper = await mountTotem()
		expect(wrapper.find('.t-head').text()).toContain('14:30')

		await vi.advanceTimersByTimeAsync(60000)
		expect(wrapper.find('.t-head').text()).toContain('14:31')
	})
})

describe('paging many servicios', () => {
	const many = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Servicio ${i + 1}`, prefix: `S0${i + 1}`, color: '#1b6ec2', ...OPEN }))
	const names = (wrapper) => wrapper.findAll('.t-card .name').map((name) => name.text())

	it('shows up to six servicios and no pager when they fit', async () => {
		publicServicios.mockResolvedValue(many(6))
		const wrapper = await mountTotem()

		expect(names(wrapper)).toHaveLength(6)
		expect(button(wrapper, 'Siguiente')).toBeUndefined()
		expect(button(wrapper, 'Anterior')).toBeUndefined()
	})

	it('pages by six with Anterior, the page and Siguiente', async () => {
		publicServicios.mockResolvedValue(many(9))
		const wrapper = await mountTotem()

		expect(names(wrapper)).toHaveLength(6)
		expect(wrapper.find('.t-pager').text()).toContain('Página 1 de 2')
		expect(button(wrapper, 'Anterior').attributes('disabled')).toBeDefined()
		await button(wrapper, 'Siguiente').trigger('click')

		expect(names(wrapper)).toEqual(['Servicio 7', 'Servicio 8', 'Servicio 9'])
		expect(wrapper.find('.t-pager').text()).toContain('Página 2 de 2')
		expect(button(wrapper, 'Siguiente').attributes('disabled')).toBeDefined()
		await button(wrapper, 'Anterior').trigger('click')
		expect(names(wrapper)).toHaveLength(6)
		expect(names(wrapper)[0]).toBe('Servicio 1')
	})

	it('never shows an empty page when the list shrinks under the patient', async () => {
		publicServicios.mockResolvedValue(many(9))
		const wrapper = await mountTotem()
		await button(wrapper, 'Siguiente').trigger('click')

		publicServicios.mockResolvedValue(many(3))
		await vi.advanceTimersByTimeAsync(60000)

		expect(names(wrapper)).toHaveLength(3)
	})

	it('starts the next patient on the first page once the ticket countdown ends', async () => {
		publicServicios.mockResolvedValue(many(9))
		issueTurno.mockResolvedValue({ id: 41, label: 'S08-G-001', servicio: 'Servicio 8', preferente: false })
		const wrapper = await mountTotem()
		await button(wrapper, 'Siguiente').trigger('click')
		await button(wrapper, 'Servicio 8').trigger('click')
		await answerQuestion(wrapper, 'No')
		await flushPromises()
		await vi.advanceTimersByTimeAsync(8000)

		expect(names(wrapper)[0]).toBe('Servicio 1')
		expect(button(wrapper, 'Anterior').attributes('disabled')).toBeDefined()
	})

	it('shows the first page again after "‹ Volver" from a servicio chosen on a later page', async () => {
		publicServicios.mockResolvedValue(many(9))
		const wrapper = await mountTotem()
		await button(wrapper, 'Siguiente').trigger('click')
		await button(wrapper, 'Servicio 9').trigger('click')
		await button(wrapper, '‹ Volver').trigger('click')

		expect(names(wrapper)[0]).toBe('Servicio 1')
	})

	it('goes back to the first page after 30 seconds without a tap on a later page', async () => {
		publicServicios.mockResolvedValue(many(9))
		const wrapper = await mountTotem()
		await button(wrapper, 'Siguiente').trigger('pointerdown')
		await button(wrapper, 'Siguiente').trigger('click')

		await vi.advanceTimersByTimeAsync(29999)
		expect(names(wrapper)[0]).toBe('Servicio 7')
		await vi.advanceTimersByTimeAsync(1)

		expect(names(wrapper)[0]).toBe('Servicio 1')
	})

	it('waits another 30 seconds after each tap on a later page', async () => {
		publicServicios.mockResolvedValue(many(9))
		const wrapper = await mountTotem()
		await button(wrapper, 'Siguiente').trigger('pointerdown')
		await button(wrapper, 'Siguiente').trigger('click')
		await vi.advanceTimersByTimeAsync(20000)
		await wrapper.find('h1').trigger('pointerdown')

		await vi.advanceTimersByTimeAsync(29999)
		expect(names(wrapper)[0]).toBe('Servicio 7')
		await vi.advanceTimersByTimeAsync(1)

		expect(names(wrapper)[0]).toBe('Servicio 1')
	})
})

describe('question screen', () => {
	it('asks the one preferente question under the unidad\'s name', async () => {
		const wrapper = await openQuestion()

		expect(wrapper.find('h1').text()).toBe('Farmacia')
		expect(wrapper.find('[aria-current="step"]').text()).toBe('Responde')
		expect(wrapper.text()).toContain('¿Tienes 60 años o más, una discapacidad o cuidas a una persona con discapacidad?')
		expect(buttons(wrapper)).toEqual(['‹ Volver', 'Sí', 'No'])
		expect(wrapper.text()).not.toContain('Toca la unidad a la que vienes')
		expect(issueTurno).not.toHaveBeenCalled()
	})

	it('says what each answer means, and shows three drawings with their words that a screen reader skips', async () => {
		const wrapper = await openQuestion()

		const answers = wrapper.findAll('.t-choices button')
		expect(answers.map((b) => document.getElementById(b.attributes('aria-describedby')).textContent.trim())).toEqual(['Atención preferente', 'Atención general'])
		expect(wrapper.findAll('.t-why li').map((li) => li.text())).toEqual(['60 años o más', 'Discapacidad', 'Cuidas a alguien'])
		expect(wrapper.findAll('.t-why li > [aria-hidden="true"] svg')).toHaveLength(3)
	})

	it('goes back to the home screen with "‹ Volver"', async () => {
		const wrapper = await openQuestion()
		await button(wrapper, '‹ Volver').trigger('click')

		expect(wrapper.text()).toContain('Toca la unidad a la que vienes')
		expect(issueTurno).not.toHaveBeenCalled()
	})
})

describe('a double tap on a servicio card', () => {
	it.each(['Sí', 'No'])('ignores "%s" tapped before the double-tap window ends', async (choice) => {
		issueTurno.mockResolvedValue({ id: 41, label: 'FAR-G-007', servicio: 'Farmacia', preferente: false })
		const wrapper = await mountTotem()
		await button(wrapper, 'Farmacia').trigger('click')
		await button(wrapper, choice).trigger('click')
		await flushPromises()

		expect(issueTurno).not.toHaveBeenCalled()
		expect(wrapper.text()).toContain('¿Tienes 60 años o más')
		expect(buttons(wrapper)).toEqual(['‹ Volver', 'Sí', 'No'])
		expect(button(wrapper, 'Sí').attributes('disabled')).toBeUndefined()
		expect(button(wrapper, 'No').attributes('disabled')).toBeUndefined()
	})

	it('answers on a tap after the window, even after a tap inside it was ignored', async () => {
		issueTurno.mockResolvedValue({ id: 41, label: 'FAR-P-014', servicio: 'Farmacia', preferente: true })
		const wrapper = await mountTotem()
		await button(wrapper, 'Farmacia').trigger('click')
		await vi.advanceTimersByTimeAsync(499)
		await button(wrapper, 'Sí').trigger('click')
		await flushPromises()
		expect(issueTurno).not.toHaveBeenCalled()

		await vi.advanceTimersByTimeAsync(1)
		await button(wrapper, 'Sí').trigger('click')
		await flushPromises()

		expect(issueTurno).toHaveBeenCalledTimes(1)
		expect(issueTurno).toHaveBeenCalledWith(1, true, null)
		expect(wrapper.find('main').text()).toContain('FAR-P-014')
	})

	it('starts the window again for a servicio chosen after "‹ Volver"', async () => {
		issueTurno.mockResolvedValue({ id: 42, label: 'VAC-P-001', servicio: 'Vacunatorio', preferente: true })
		const wrapper = await mountTotem()
		await button(wrapper, 'Farmacia').trigger('click')
		await pastDoubleTap()
		await button(wrapper, '‹ Volver').trigger('click')
		await pastDoubleTap()
		await button(wrapper, 'Vacunatorio').trigger('click')
		await button(wrapper, 'Sí').trigger('click')
		await flushPromises()
		expect(issueTurno).not.toHaveBeenCalled()

		await pastDoubleTap()
		await button(wrapper, 'Sí').trigger('click')
		await flushPromises()

		expect(issueTurno).toHaveBeenCalledWith(2, true, null)
	})
})

describe('a double tap on a way home', () => {
	const home = 'Toca la unidad a la que vienes'

	const refusedFarmacia = () => refused(refusal(422, 'Esta unidad no está disponible.'))

	async function backFromFarmacia() {
		const wrapper = await openQuestion()
		await pastDoubleTap()
		return wrapper
	}

	it.each([
		['Volver al inicio', refusedFarmacia],
		['‹ Volver', backFromFarmacia],
	])('ignores a servicio card tapped at once after "%s"', async (way, reach) => {
		const wrapper = await reach()
		await button(wrapper, way).trigger('click')
		expect(wrapper.text()).toContain(home) // the way home acts on its first tap

		await button(wrapper, 'Vacunatorio').trigger('click')

		expect(wrapper.text()).toContain(home)
		expect(wrapper.text()).not.toContain('¿Tienes 60 años o más')
		expect(wrapper.find('h1').text()).toBe(home)
	})

	it.each([
		['Volver al inicio', refusedFarmacia],
		['‹ Volver', backFromFarmacia],
	])('opens the question for a servicio card tapped after the window that follows "%s"', async (way, reach) => {
		const wrapper = await reach()
		await button(wrapper, way).trigger('click')
		await button(wrapper, 'Vacunatorio').trigger('click')

		await pastDoubleTap()
		await button(wrapper, 'Vacunatorio').trigger('click')

		expect(wrapper.text()).toContain('¿Tienes 60 años o más')
		expect(wrapper.find('header').text()).toContain('Vacunatorio')
	})
})

describe('issuing a turno', () => {
	const issued = (label, preferente) => ({ id: 41, label, servicio: 'Farmacia', preferente })

	async function answer(choice) {
		const wrapper = await openQuestion()
		await answerQuestion(wrapper, choice)
		await flushPromises()
		return wrapper
	}

	it('issues a preferente turno on "Sí" and shows the ticket screen', async () => {
		issueTurno.mockResolvedValue(issued('FAR-P-014', true))
		const wrapper = await answer('Sí')
		const screen = wrapper.find('main')

		expect(issueTurno).toHaveBeenCalledTimes(1)
		expect(issueTurno).toHaveBeenCalledWith(1, true, null)
		expect(screen.text()).toContain('Tu turno')
		expect(screen.text()).toContain('FAR-P-014')
		expect(screen.text()).toContain('Farmacia')
		expect(screen.text()).toContain('Atención preferente')
		expect(screen.text()).toContain('Retira tu ticket y espera tu llamado.')
	})

	it('still shows and prints the ticket when the patient left the question while it was being issued', async () => {
		let arrive
		issueTurno.mockReturnValue(new Promise((resolve) => (arrive = resolve)))
		const wrapper = await openQuestion()
		await answerQuestion(wrapper, 'No')
		await button(wrapper, '‹ Volver').trigger('click')
		arrive(issued('FAR-G-007', false))
		await flushPromises()

		expect(wrapper.find('main').text()).toContain('FAR-G-007')
		expect(window.print).toHaveBeenCalledTimes(1)
	})

	it('issues a general turno on "No", without the preferente chip', async () => {
		issueTurno.mockResolvedValue(issued('FAR-G-007', false))
		const wrapper = await answer('No')
		const screen = wrapper.find('main')

		expect(issueTurno).toHaveBeenCalledWith(1, false, null)
		expect(screen.text()).toContain('FAR-G-007')
		expect(screen.text()).not.toContain('Atención preferente')
	})

	it('colors the ticket in the servicio color', async () => {
		issueTurno.mockResolvedValue(issued('FAR-G-007', false))
		const wrapper = await answer('No')

		expect(wrapper.find('main').element.style.backgroundColor).toBe('rgb(27, 110, 194)')
		expect(wrapper.find('main').element.style.color).toBe('rgb(255, 255, 255)')
	})

	it('empties «Terminar» and returns home after 8 seconds', async () => {
		issueTurno.mockResolvedValue(issued('FAR-G-007', false))
		const wrapper = await answer('No')

		expect(remaining(wrapper)).toBe(1)
		await vi.advanceTimersByTimeAsync(7000)
		expect(remaining(wrapper)).toBe(0)
		await vi.advanceTimersByTimeAsync(999)
		expect(wrapper.text()).toContain('FAR-G-007')
		await vi.advanceTimersByTimeAsync(1)

		expect(wrapper.text()).toContain('Toca la unidad a la que vienes')
		expect(wrapper.text()).not.toContain('FAR-G-007')
	})

	it('takes one turno even when the choice is tapped twice before the answer arrives', async () => {
		let arrive
		issueTurno.mockReturnValue(new Promise((resolve) => (arrive = resolve)))
		const wrapper = await openQuestion()
		await answerQuestion(wrapper, 'No')
		await button(wrapper, 'No').trigger('click')
		await button(wrapper, 'Sí').trigger('click')
		arrive(issued('FAR-G-007', false))
		await flushPromises()

		expect(issueTurno).toHaveBeenCalledTimes(1)
		expect(wrapper.find('main').text()).toContain('FAR-G-007')
	})
})

describe('a totem with its own address', () => {
	it('asks for the unidades of its own totem and says which totem the ticket is taken at', async () => {
		provideEstablishment('CESFAM Ejemplo', { slug: 'sala-sur' })
		issueTurno.mockResolvedValue({ id: 41, label: 'FAR-G-001', servicio: 'Farmacia', preferente: false, printed: true })
		const wrapper = await mountTotem()

		expect(publicServicios).toHaveBeenCalledWith('sala-sur')
		await button(wrapper, 'Farmacia').trigger('click')
		await answerQuestion(wrapper, 'No')
		await flushPromises()

		expect(issueTurno).toHaveBeenCalledWith(1, false, 'sala-sur')
	})

	it('is the default kiosk when the page names no totem', async () => {
		await mountTotem()

		expect(publicServicios).toHaveBeenCalledWith(null)
	})
})

describe('printing the ticket', () => {
	async function issue(result, choice) {
		issueTurno.mockResolvedValue(result)
		provideEstablishment('CESFAM Ejemplo')
		const wrapper = await openQuestion()
		expect(window.print).not.toHaveBeenCalled()
		await answerQuestion(wrapper, choice)
		await flushPromises()
		return wrapper
	}

	it('asks the browser to print once the turno is issued', async () => {
		await issue({ id: 41, label: 'FAR-P-014', servicio: 'Farmacia', preferente: true }, 'Sí')

		expect(window.print).toHaveBeenCalledTimes(1)
	})

	it('prints through the browser when the server has no network printer for this totem (printed: null)', async () => {
		await issue({ id: 41, label: 'FAR-P-014', servicio: 'Farmacia', preferente: true, printed: null }, 'Sí')

		expect(window.print).toHaveBeenCalledTimes(1)
	})

	it('does not print through the browser when the server printed the ticket, and says to take it', async () => {
		const wrapper = await issue({ id: 41, label: 'FAR-P-014', servicio: 'Farmacia', preferente: true, printed: true }, 'Sí')

		expect(window.print).not.toHaveBeenCalled()
		expect(wrapper.find('.paper').exists()).toBe(false)
		expect(wrapper.find('.t-ticket').text()).toContain('Retira tu ticket y espera tu llamado.')
		expect(wrapper.find('.t-ticket').text()).toContain('Tu turno')
	})

	it('when the printer did not answer, shows the number and sends the patient to SOME, without printing', async () => {
		const wrapper = await issue({ id: 41, label: 'FAR-P-014', servicio: 'Farmacia', preferente: true, printed: false }, 'Sí')
		const screen = wrapper.find('.t-ticket')

		expect(window.print).not.toHaveBeenCalled()
		expect(wrapper.find('.paper').exists()).toBe(false)
		expect(screen.find('.num').text()).toBe('FAR-P-014')
		expect(screen.find('p').text()).toBe('No se pudo imprimir. Acércate a SOME.')
		expect(screen.text()).not.toContain('Tu turno')
		expect(screen.text()).not.toContain('Retira tu ticket')
	})

	it('still goes back to the start after the countdown when the printer did not answer', async () => {
		const wrapper = await issue({ id: 41, label: 'FAR-P-014', servicio: 'Farmacia', preferente: false, printed: false }, 'No')

		await vi.advanceTimersByTimeAsync(8000)

		expect(wrapper.text()).toContain('Toca la unidad a la que vienes')
	})

	it('prepares the paper ticket with the establishment, the label, the servicio, the date and the instruction', async () => {
		const wrapper = await issue({ id: 41, label: 'FAR-P-014', servicio: 'Farmacia', preferente: true }, 'Sí')
		const paper = wrapper.find('.paper')

		expect(paper.text()).toContain('CESFAM Ejemplo')
		expect(paper.text()).toContain('FAR-P-014')
		expect(paper.text()).toContain('Farmacia')
		expect(paper.text()).toContain('ATENCIÓN PREFERENTE')
		expect(paper.text()).toContain('18-10-2026 · 14:30')
		expect(paper.text()).toContain('Espera tu llamado en la sala de espera. Mira la pantalla y escucha el aviso.')
	})

	it('leaves the preferente box off a general ticket', async () => {
		const wrapper = await issue({ id: 42, label: 'FAR-G-007', servicio: 'Farmacia', preferente: false }, 'No')

		expect(wrapper.find('.paper').text()).toContain('FAR-G-007')
		expect(wrapper.find('.paper').text()).not.toContain('ATENCIÓN PREFERENTE')
	})
})

describe('when the server refuses the turno', () => {
	it('shows the server sentence in an alert on the question screen, with a way home', async () => {
		const wrapper = await refused(refusal(422, 'Hoy ya no quedan turnos para Farmacia.'))
		const alert = wrapper.find('[role="alert"]')

		expect(alert.text()).toContain('Hoy ya no quedan turnos para Farmacia.')
		expect(wrapper.find('h1').text()).toBe('Farmacia') // still under the unidad's name
		expect(buttons(wrapper)).toEqual(['Volver al inicio'])
		expect(window.print).not.toHaveBeenCalled()
		expect(wrapper.text()).not.toContain('Sin conexión')

		await button(wrapper, 'Volver al inicio').trigger('click')
		expect(wrapper.text()).toContain('Toca la unidad a la que vienes')
		expect(wrapper.find('[role="alert"]').exists()).toBe(false)
	})

	it('says that the servicio no longer exists when the server does (404)', async () => {
		const wrapper = await refused(refusal(404, 'Esa unidad ya no existe.'))

		expect(wrapper.find('[role="alert"]').text()).toContain('Esa unidad ya no existe.')
	})

	it('still says something when the server gave no sentence', async () => {
		const wrapper = await refused(refusal(500))

		expect(wrapper.find('[role="alert"]').text()).toContain('No pudimos entregar tu turno. Inténtalo de nuevo.')
	})

	it('does not show a late refusal to the next patient', async () => {
		let fail
		issueTurno.mockReturnValue(new Promise((resolve, reject) => (fail = reject)))
		const wrapper = await openQuestion()
		await answerQuestion(wrapper, 'No')
		await button(wrapper, '‹ Volver').trigger('click')
		fail(refusal(422, 'Hoy ya no quedan turnos para Farmacia.'))
		await flushPromises()
		await answerQuestion(wrapper, 'Vacunatorio')

		expect(wrapper.text()).toContain('¿Tienes 60 años o más')
		expect(wrapper.find('[role="alert"]').exists()).toBe(false)
	})

	// The first patient taps "No", leaves (`leave`) before the server answers, and the next one chooses `next`;
	// only then is the first request refused.
	async function refusedAfterNextChoice(leave, next) {
		let fail
		issueTurno.mockReturnValue(new Promise((resolve, reject) => (fail = reject)))
		const wrapper = await openQuestion()
		await answerQuestion(wrapper, 'No')
		await leave(wrapper)
		await answerQuestion(wrapper, next)
		fail(refusal(422, 'Hoy ya no quedan turnos para Farmacia.'))
		await flushPromises()
		return wrapper
	}
	const byVolver = (wrapper) => button(wrapper, '‹ Volver').trigger('click')
	const byIdleTimeout = () => vi.advanceTimersByTimeAsync(30000)

	it.each([
		['leaves by "‹ Volver" and the next patient chooses another unidad', byVolver, 'Vacunatorio', 'Vacunatorio'],
		['leaves by "‹ Volver" and the next patient chooses the same unidad', byVolver, 'Farmacia', 'Farmacia'],
		['walks away and the next patient chooses another unidad', byIdleTimeout, 'Vacunatorio', 'Vacunatorio'],
	])('does not show a refusal that arrives after the patient %s', async (_, leave, next, band) => {
		const wrapper = await refusedAfterNextChoice(leave, next)

		expect(wrapper.find('[role="alert"]').exists()).toBe(false)
		expect(wrapper.find('.t-head').text()).toContain(band)
		expect(button(wrapper, 'Sí').exists()).toBe(true)
		expect(button(wrapper, 'No').exists()).toBe(true)
	})

	it('does not carry the error into the next patient', async () => {
		const wrapper = await refused(refusal(422, 'Hoy ya no quedan turnos para Farmacia.'))
		await button(wrapper, 'Volver al inicio').trigger('click')
		await answerQuestion(wrapper, 'Farmacia')

		expect(wrapper.find('[role="alert"]').exists()).toBe(false)
		expect(button(wrapper, 'No').attributes('disabled')).toBeUndefined()
	})
})

describe('when the network is down', () => {
	const noAnswer = () => new Error('Network Error') // an axios network failure has no `response`
	const overlay = (wrapper) => wrapper.find('[role="alert"]')

	it('covers the screen with the offline notice when the servicios cannot be loaded', async () => {
		publicServicios.mockRejectedValue(noAnswer())
		const wrapper = await mountTotem()

		expect(overlay(wrapper).text()).toContain('Sin conexión')
		expect(overlay(wrapper).text()).toContain('Acércate a SOME.')
		expect(overlay(wrapper).text()).toContain('Reintentando…')
	})

	it('keeps retrying and clears the notice as soon as the servicios load again', async () => {
		publicServicios.mockRejectedValue(noAnswer())
		const wrapper = await mountTotem()
		expect(overlay(wrapper).exists()).toBe(true)

		publicServicios.mockResolvedValue([VACUNAS])
		await vi.advanceTimersByTimeAsync(30000)

		expect(overlay(wrapper).exists()).toBe(false)
		expect(buttons(wrapper)).toEqual(['Vacunatorio'])
	})

	it('shows the notice, not a refusal, when taking the turno fails without an answer', async () => {
		const wrapper = await openQuestion()
		issueTurno.mockRejectedValue(noAnswer())
		publicServicios.mockRejectedValue(noAnswer()) // the server really is unreachable
		await answerQuestion(wrapper, 'No')
		await flushPromises()

		expect(overlay(wrapper).text()).toContain('Sin conexión')
		expect(wrapper.text()).not.toContain('No pudimos entregar tu turno')
		expect(window.print).not.toHaveBeenCalled()
	})

	it('checks again at once after such a failure, and clears the notice if the server is back', async () => {
		const wrapper = await openQuestion()
		issueTurno.mockRejectedValue(noAnswer())
		await answerQuestion(wrapper, 'No')
		await flushPromises()
		expect(publicServicios).toHaveBeenCalledTimes(2)

		expect(overlay(wrapper).exists()).toBe(false)
	})
})

describe('a patient who walks away', () => {
	it('returns to the home screen after 30 seconds without a tap on the question', async () => {
		const wrapper = await openQuestion()

		await vi.advanceTimersByTimeAsync(29999)
		expect(wrapper.text()).toContain('¿Tienes 60 años o más')
		await vi.advanceTimersByTimeAsync(1)

		expect(wrapper.text()).toContain('Toca la unidad a la que vienes')
		expect(issueTurno).not.toHaveBeenCalled()
	})

	it('waits another 30 seconds after each tap on the screen', async () => {
		const wrapper = await openQuestion()

		await vi.advanceTimersByTimeAsync(20000)
		await wrapper.find('header').trigger('pointerdown')
		await vi.advanceTimersByTimeAsync(20000)
		expect(wrapper.text()).toContain('¿Tienes 60 años o más')
		await vi.advanceTimersByTimeAsync(10000)

		expect(wrapper.text()).toContain('Toca la unidad a la que vienes')
	})

	it('does not cut the ticket screen short when the answer was slow to arrive', async () => {
		let arrive
		issueTurno.mockReturnValue(new Promise((resolve) => (arrive = resolve)))
		const wrapper = await openQuestion()
		// A real tap's pointerdown comes between the window and its click, so this answer is spelled out.
		await pastDoubleTap()
		await button(wrapper, 'No').trigger('pointerdown')
		await button(wrapper, 'No').trigger('click')
		await vi.advanceTimersByTimeAsync(28000)
		arrive({ id: 43, label: 'FAR-G-008', servicio: 'Farmacia', preferente: false })
		await flushPromises()

		await vi.advanceTimersByTimeAsync(5000) // 33 s after the tap
		expect(wrapper.find('main').text()).toContain('FAR-G-008')
		expect(remaining(wrapper)).toBeCloseTo(2 / 7)
	})

	it('does not pull the next patient back home with the previous one\'s wait', async () => {
		const wrapper = await openQuestion()
		await vi.advanceTimersByTimeAsync(25000)
		await button(wrapper, '‹ Volver').trigger('click')
		await answerQuestion(wrapper, 'Vacunatorio')

		await vi.advanceTimersByTimeAsync(10000) // 35.5 s after the first patient arrived, 10 s after this one
		expect(wrapper.text()).toContain('¿Tienes 60 años o más')
	})
})

// jsdom lays nothing out, so the stylesheet's contract is read from the source itself.
describe('stylesheet contract', () => {
	const css = source.slice(source.indexOf('<style'))
	const flat = css.replace(/\s+/g, ' ')

	it('prints only the 80 mm paper ticket', () => {
		expect(flat).toContain('@page { size: 80mm auto; margin: 0; }')
		const print = flat.slice(flat.indexOf('@media print'))
		expect(print).toMatch(/\.t-root \{ display: none;/)
		expect(print).toMatch(/\.paper \{ display: flex;/)
	})

	it('sizes the screens from one fitted unit inside a container, switching to landscape by aspect ratio', () => {
		expect(flat).toContain('container: scr / size')
		expect(flat).toContain('.t-page .t-root { position: fixed; inset: 0;') // over Nextcloud's own padded container
		expect(flat).toContain('--k: min(100cqw / 1080, 100cqh / 1920)')
		expect(flat).toContain('@container scr (aspect-ratio > 1)')
		expect(flat).toContain('--k: min(100cqw / 1920, 100cqh / 1080)')
	})

	it('puts every screen rule under .t-page, so Nextcloud\'s `button:not(.button-vue)` reset (0,1,1) cannot win', () => {
		const screenCss = css.slice(0, css.indexOf('/* The paper ticket')).replace(/\/\*[\s\S]*?\*\//g, '')
		const selectors = [...screenCss.matchAll(/([^{}]+)\{/g)].map((m) => m[1].trim()).filter((sel) => !sel.startsWith('@') && !sel.startsWith('<style') && sel !== '')
		const loose = selectors.flatMap((list) => list.split(',')).map((sel) => sel.trim()).filter((sel) => /\.(t-|totem|screen)/.test(sel) && !sel.startsWith('.t-page'))
		expect(loose).toEqual([])
	})

	it.each(Object.entries(import.meta.glob('./*.vue', { query: '?raw', import: 'default', eager: true })))('has no fixed-pixel sizes in %s', (_, file) => {
		expect(file.slice(file.indexOf('<style'))).not.toMatch(/\d\s?px/)
	})
})
