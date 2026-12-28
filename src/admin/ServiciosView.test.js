import { flushPromises, mount } from '@vue/test-utils'
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api.js', async (importActual) => ({
	...(await importActual()),
	admin: {
		servicios: { list: vi.fn(), save: vi.fn() },
		boxes: { list: vi.fn(), save: vi.fn(), remove: vi.fn() },
	},
}))

import ServicioCard from '../totem/ServicioCard.vue'
import ServiciosView from './ServiciosView.vue'
import { admin } from '../api.js'
import { stubLayout } from '../totem/test-helpers.js'
import { field } from './test-helpers.js'

const FARMACIA = { id: 1, name: 'Farmacia', prefix: 'FAR', color: '#0b6e4f', opens: '07:30', closes: '16:30', dailyQuota: null, active: true, isSector: false }
const MUESTRAS = { id: 2, name: 'Toma de Muestras', prefix: 'MUE', color: '#7a3e9d', opens: '07:30', closes: '10:30', dailyQuota: 80, active: false, isSector: false }
const AZUL = { id: 4, name: 'Sector Azul', prefix: 'AZU', color: '#1d5a8a', opens: '08:00', closes: '17:00', dailyQuota: null, active: true, isSector: true }
const VENTANILLA1 = { id: 20, name: 'Ventanilla 1', servicioIds: [1] }
const VENTANILLA3 = { id: 30, name: 'Ventanilla 3', servicioIds: [1, 2] }
const OF_MUESTRAS = { id: 40, name: 'Ventanilla 2', servicioIds: [2] }

async function mountView() {
	const wrapper = mount(ServiciosView, { attachTo: document.body })
	await flushPromises()
	return wrapper
}

const tiles = (wrapper) => wrapper.findAll('article')
const pick = (wrapper, name) => wrapper.find(`button[aria-label="Editar ${name}"]`).trigger('click')
const openNew = (wrapper) => wrapper.findAll('button').find((button) => button.text() === 'Nueva unidad').trigger('click')

beforeEach(() => {
	stubLayout()
	vi.clearAllMocks()
	document.body.innerHTML = ''
	admin.servicios.list.mockResolvedValue([FARMACIA, MUESTRAS])
	admin.boxes.list.mockResolvedValue([])
})

describe('ServiciosView list', () => {
	it('shows each servicio as a tile in its color, with prefix, hours, daily quota and state', async () => {
		const wrapper = await mountView()

		expect(tiles(wrapper).map((tile) => [tile.find('h3').text(), ...tile.findAll('header span, dd').map((fact) => fact.text())])).toEqual([
			['Farmacia', 'FAR', '07:30 a 16:30', 'Sin límite', 'Activa'],
			['Toma de Muestras', 'MUE', '07:30 a 10:30', '80', 'Inactiva'],
		])
		const { backgroundColor, color } = window.getComputedStyle(tiles(wrapper)[0].find('header').element)
		expect([backgroundColor, color]).toEqual(['rgb(11, 110, 79)', 'rgb(255, 255, 255)'])
	})

	it('says which servicios are sectors', async () => {
		admin.servicios.list.mockResolvedValue([FARMACIA, AZUL])

		const wrapper = await mountView()

		expect(tiles(wrapper).map((tile) => tile.find('dl').text().includes('Sector'))).toEqual([false, true])
	})

	it('marks the tile that is open in the editor', async () => {
		const wrapper = await mountView()

		await pick(wrapper, 'Toma de Muestras')

		expect(tiles(wrapper).map((tile) => tile.classes('totem-tile--selected'))).toEqual([false, true])
		expect(wrapper.findAll('[aria-pressed]').map((button) => button.attributes('aria-pressed'))).toEqual(['false', 'true'])
	})
})

describe('ServiciosView loading', () => {
	it('says so and offers no "+ Ventanilla" when the ventanillas could not be loaded: no number is known to be free', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {})
		admin.boxes.list.mockRejectedValue(new Error('Network Error'))

		const wrapper = await mountView()

		expect(wrapper.find('[role="alert"]').text()).toBe('No se pudo cargar la lista de unidades.')
		expect(tiles(wrapper)).toHaveLength(0)
	})

	it('tells the admin when the list could not be loaded', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {})
		admin.servicios.list.mockRejectedValue(new Error('Network Error'))

		const wrapper = await mountView()

		expect(wrapper.find('[role="alert"]').text()).toBe('No se pudo cargar la lista de unidades.')
	})

	it('invites the admin to create the first servicio when there are none', async () => {
		admin.servicios.list.mockResolvedValue([])

		const wrapper = await mountView()

		expect(wrapper.text()).toContain('Todavía no hay unidades. Completa el formulario para crear la primera.')
	})
})

describe('ServiciosView section', () => {
	it('titles the page Unidades y ventanillas and keeps the form closed until one is picked or a new one is asked for', async () => {
		const wrapper = await mountView()

		expect(wrapper.find('h2').text()).toBe('Unidades y ventanillas')
		expect(wrapper.find('aside').exists()).toBe(false)
	})

	it('opens an empty form in the sidebar for "Nueva unidad"', async () => {
		const wrapper = await mountView()

		await openNew(wrapper)

		expect(wrapper.find('aside h2').text()).toBe('Nueva unidad')
		expect(wrapper.find('aside').text()).toContain('Completa el formulario')
		expect(field(wrapper, 'Nombre').value).toBe('')
	})

	it('opens the picked unidad in the sidebar, named for it', async () => {
		const wrapper = await mountView()

		await pick(wrapper, 'Farmacia')

		expect(wrapper.find('aside h2').text()).toBe('Farmacia')
		expect(wrapper.find('aside').text()).toContain('Editar unidad')
	})

	it('closes the sidebar with its own close button', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)

		await wrapper.find('aside button[aria-label]').trigger('click')

		expect(wrapper.find('aside').exists()).toBe(false)
	})
})

describe('ServiciosView form', () => {
	it('offers the fields of a new servicio, each with a visible label and the capped lengths', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)

		expect(field(wrapper, 'Nombre').maxLength).toBe(60)
		expect(field(wrapper, 'Prefijo').maxLength).toBe(4)
		expect(field(wrapper, 'Cupo diario').type).toBe('number')
		expect(field(wrapper, 'Abre').type).toBe('time')
		expect(field(wrapper, 'Cierra').type).toBe('time')
		expect(field(wrapper, 'Otro color').type).toBe('color')
		expect(wrapper.find('button[type="submit"]').text()).toBe('Guardar unidad')
	})

	it('offers "Es un sector", off for a new servicio', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)

		expect(field(wrapper, 'Es un sector').checked).toBe(false)
	})
})

describe('ServiciosView live card', () => {
	it('shows the totem\'s card of what the form holds, open, and reports a legible contrast', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)

		await wrapper.find('input[type="color"]').setValue('#1d5a8a')
		await wrapper.find('input[maxlength="60"]').setValue('Vacunatorio')
		await wrapper.find('input[maxlength="4"]').setValue('vac')
		await wrapper.findAll('input[type="time"]').at(1).setValue('13:45')

		const { servicio } = wrapper.findComponent(ServicioCard).props()
		expect(servicio).toMatchObject({ name: 'Vacunatorio', prefix: 'VAC', color: '#1d5a8a', closes: '13:45', isOpen: true })
		expect(wrapper.find('[role="status"]').text()).toBe('Contraste 7,3:1')
		expect(wrapper.find('[role="alert"]').exists()).toBe(false)
	})

	it('cannot be pressed nor read twice: it is out of reach of the keyboard and of screen readers', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)

		expect(wrapper.findComponent(ServicioCard).element.closest('[inert]')).not.toBeNull()
	})

	it('picks one of the tested colors, and none of them is picked for any other color', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)
		const picked = () => wrapper.findAll('input[type="radio"]').filter((radio) => radio.element.checked).map((radio) => radio.attributes('aria-label'))

		await wrapper.find('input[aria-label="Morado"]').setValue()
		expect(field(wrapper, 'Otro color').value).toBe('#6b3fa0')
		expect(picked()).toEqual(['Morado'])

		await wrapper.find('input[type="color"]').setValue('#1d5a8a')
		expect(picked()).toEqual([])
	})

	it('says so, and how to fix it, when the best text color is not legible on the chosen color', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)

		await wrapper.find('input[type="color"]').setValue('#6f7f8f')

		expect(wrapper.find('[role="alert"]').text()).toBe('Contraste 4,1:1. Elige un color más oscuro o más claro.')
	})
})

describe('ServiciosView picking', () => {
	it('loads a picked servicio into the form, state included', async () => {
		const wrapper = await mountView()

		await pick(wrapper, 'Toma de Muestras')

		expect(field(wrapper, 'Nombre').value).toBe('Toma de Muestras')
		expect(field(wrapper, 'Prefijo').value).toBe('MUE')
		expect(field(wrapper, 'Cupo diario').value).toBe('80')
		expect(field(wrapper, 'Abre').value).toBe('07:30')
		expect(field(wrapper, 'Cierra').value).toBe('10:30')
		expect(field(wrapper, 'Otro color').value).toBe('#7a3e9d')
		expect(field(wrapper, 'Activa').checked).toBe(false)
		expect(field(wrapper, 'Es un sector').checked).toBe(false)
	})

	it('loads a sector with "Es un sector" on, and "Nueva unidad" turns it off again', async () => {
		admin.servicios.list.mockResolvedValue([FARMACIA, AZUL])
		const wrapper = await mountView()

		await pick(wrapper, 'Sector Azul')
		expect(field(wrapper, 'Es un sector').checked).toBe(true)

		await wrapper.findAll('button').find((button) => button.text() === 'Nueva unidad').trigger('click')
		expect(field(wrapper, 'Es un sector').checked).toBe(false)
	})

	it('"Nueva unidad" clears the form back to a new one, active by default', async () => {
		const wrapper = await mountView()
		await pick(wrapper, 'Toma de Muestras')

		await wrapper.findAll('button').find((button) => button.text() === 'Nueva unidad').trigger('click')

		expect(field(wrapper, 'Nombre').value).toBe('')
		expect(field(wrapper, 'Prefijo').value).toBe('')
		expect(field(wrapper, 'Cupo diario').value).toBe('')
		expect(field(wrapper, 'Activa').checked).toBe(true)
	})
})

describe('ServiciosView saving', () => {
	async function submit(wrapper) {
		await wrapper.find('form').trigger('submit')
		await flushPromises()
	}

	it('creates a servicio with an empty quota sent as null, puts it in the list with no second read and says "Guardado."', async () => {
		admin.servicios.save.mockResolvedValue({ ...FARMACIA, id: 3 })
		const wrapper = await mountView()
		await openNew(wrapper)
		await wrapper.find('input[maxlength="60"]').setValue('Vacunatorio')
		await wrapper.find('input[maxlength="4"]').setValue('vac')
		await wrapper.find('input[type="color"]').setValue('#1d5a8a')
		admin.servicios.list.mockClear()
		const before = tiles(wrapper).length

		await submit(wrapper)

		expect(admin.servicios.save).toHaveBeenCalledWith(null, {
			name: 'Vacunatorio',
			prefix: 'vac',
			dailyQuota: null,
			opens: '08:00',
			closes: '17:00',
			color: '#1d5a8a',
			active: true,
			isSector: false,
		})
		expect(admin.servicios.list).not.toHaveBeenCalled()
		expect(tiles(wrapper)).toHaveLength(before + 1)
		expect(wrapper.text()).toContain('Guardado.')
	})

	it('saves a servicio marked as a sector as one', async () => {
		admin.servicios.save.mockResolvedValue(AZUL)
		const wrapper = await mountView()
		await openNew(wrapper)
		await wrapper.find('input[maxlength="60"]').setValue('Sector Azul')
		await wrapper.find('input[maxlength="4"]').setValue('azu')
		await field(wrapper, 'Es un sector').click()

		await submit(wrapper)

		expect(admin.servicios.save).toHaveBeenCalledWith(null, expect.objectContaining({ name: 'Sector Azul', isSector: true }))
	})

	it('updates a picked servicio under its id, sending the quota as a number', async () => {
		admin.servicios.save.mockResolvedValue(MUESTRAS)
		const wrapper = await mountView()
		await pick(wrapper, 'Toma de Muestras')
		await wrapper.find('input[type="number"]').setValue('90')

		await submit(wrapper)

		expect(admin.servicios.save).toHaveBeenCalledWith(2, expect.objectContaining({ dailyQuota: 90, active: false, prefix: 'MUE' }))
	})

	it('keeps editing the servicio it just created, so saving again updates instead of duplicating', async () => {
		admin.servicios.save.mockResolvedValue({ ...FARMACIA, id: 3 })
		const wrapper = await mountView()
		await openNew(wrapper)
		await submit(wrapper)

		await submit(wrapper)

		expect(admin.servicios.save).toHaveBeenNthCalledWith(1, null, expect.anything())
		expect(admin.servicios.save).toHaveBeenNthCalledWith(2, 3, expect.anything())
	})

	it('shows the sentence of a refusal next to the form and does not claim it saved', async () => {
		admin.servicios.save.mockRejectedValue({ response: { status: 422, data: { message: 'Ya existe una unidad con el prefijo FAR.' } } })
		const wrapper = await mountView()
		await openNew(wrapper)

		await submit(wrapper)

		expect(wrapper.find('[role="alert"]').text()).toBe('Ya existe una unidad con el prefijo FAR.')
		expect(wrapper.text()).not.toContain('Guardado.')
	})

	it('says the servicio no longer exists on a 404, and refreshes the list', async () => {
		admin.servicios.save.mockRejectedValue({ response: { status: 404 } })
		const wrapper = await mountView()
		await pick(wrapper, 'Farmacia')
		admin.servicios.list.mockClear()

		await submit(wrapper)

		expect(wrapper.find('[role="alert"]').text()).toBe('Esta unidad ya no existe.')
		expect(admin.servicios.list).toHaveBeenCalledTimes(1)
	})

	it('drops the previous outcome when another servicio is picked or a new one is started', async () => {
		admin.servicios.save.mockResolvedValue(FARMACIA)
		const wrapper = await mountView()
		await openNew(wrapper)
		await submit(wrapper)
		expect(wrapper.text()).toContain('Guardado.')

		await pick(wrapper, 'Toma de Muestras')

		expect(wrapper.text()).not.toContain('Guardado.')
	})
})

describe('ServiciosView ventanillas', () => {
	const button = (wrapper, text) => wrapper.findAll('button').find((candidate) => candidate.text() === text)
	const group = (wrapper, name) => wrapper.find(`aside [role="group"][aria-label="${name}"]`)
	const groups = (wrapper) => wrapper.findAll('aside [role="group"][aria-label]').map((candidate) => candidate.attributes('aria-label'))
	const listed = (wrapper) => tiles(wrapper).map((tile) => tile.findAll('li').map((item) => item.text().replace(/\s+/g, ' ')))
	const nameOf = (wrapper, name) => group(wrapper, name).find('input[maxlength="14"]')
	const refusal = (status, message) => ({ response: { status, data: { message } } })

	const open = (wrapper, name = 'Farmacia') => pick(wrapper, name)

	async function submit(wrapper) {
		await wrapper.find('form').trigger('submit')
		await flushPromises()
	}

	async function add(wrapper, unidad = 'Farmacia') {
		await wrapper.find(`button[aria-label="Agregar ventanilla a ${unidad}"]`).trigger('click')
		await flushPromises()
	}

	const askToDelete = (wrapper, name) => group(wrapper, name).findAll('button').find((candidate) => candidate.text() === 'Eliminar ventanilla').trigger('click')

	async function confirmDeletion(wrapper, name) {
		await askToDelete(wrapper, name)
		await button(wrapper, 'Sí, eliminar').trigger('click')
		await flushPromises()
	}

	beforeEach(() => {
		admin.boxes.list.mockResolvedValue([VENTANILLA1, OF_MUESTRAS, VENTANILLA3])
		admin.servicios.save.mockResolvedValue(FARMACIA)
	})

	it('lists each ventanilla under its own unidad, with the ones it helps', async () => {
		const wrapper = await mountView()

		expect(listed(wrapper)).toEqual([['Ventanilla 1', 'Ventanilla 3 También Toma de Muestras'], ['Ventanilla 2']])
	})

	it('opens them in the editor of their unidad, with every other unidad under "También atiende"', async () => {
		const wrapper = await mountView()

		await open(wrapper)

		expect(groups(wrapper)).toEqual(['Ventanilla 1', 'Ventanilla 3'])
		expect(nameOf(wrapper, 'Ventanilla 3').element.value).toBe('Ventanilla 3')
		const help = group(wrapper, 'Ventanilla 3').find('fieldset')
		expect(help.find('legend').text()).toBe('También atiende')
		expect(help.findAll('input[type="checkbox"]').map((box) => box.element.checked)).toEqual([true])
		expect(help.text()).toContain('Toma de Muestras')
	})

	it('has no "También atiende" while there is no other unidad', async () => {
		admin.servicios.list.mockResolvedValue([FARMACIA])
		admin.boxes.list.mockResolvedValue([VENTANILLA1])
		const wrapper = await mountView()

		await open(wrapper)

		expect(group(wrapper, 'Ventanilla 1').find('fieldset').exists()).toBe(false)
	})

	it.each([
		[[], 'Ventanilla 1'],
		[['Ventanilla 1', 'Ventanilla 3'], 'Ventanilla 2'],
		[['Ventanilla 1', 'Ventanilla 2'], 'Ventanilla 3'],
		[['Box 1', 'Preferente'], 'Ventanilla 2'],
		[['Ventanilla 10'], 'Ventanilla 1'],
		[['Ventanilla1K2Z'], 'Ventanilla 1'],
	])('with %j, "Agregar ventanilla" proposes %s and stores nothing yet', async (names, proposed) => {
		admin.boxes.list.mockResolvedValue([...names.map((name, index) => ({ id: 50 + index, name, servicioIds: [1] })), OF_MUESTRAS])
		const wrapper = await mountView()
		await open(wrapper)

		await button(wrapper, 'Agregar ventanilla').trigger('click')

		expect(groups(wrapper)).toEqual([...names, proposed])
		expect(admin.boxes.save).not.toHaveBeenCalled()
	})

	it('saves only the ventanillas that changed, their own unidad first', async () => {
		admin.boxes.save.mockImplementation(async (id, body) => ({ id: id ?? 60, ...body }))
		const wrapper = await mountView()
		await open(wrapper)
		await nameOf(wrapper, 'Ventanilla 3').setValue('Preferente')
		await button(wrapper, 'Agregar ventanilla').trigger('click')

		await submit(wrapper)

		expect(admin.boxes.save.mock.calls).toEqual([
			[30, { name: 'Preferente', servicioIds: [1, 2] }],
			[null, { name: 'Ventanilla 2', servicioIds: [1] }],
		])
		expect(listed(wrapper)[0]).toEqual(['Preferente También Toma de Muestras', 'Ventanilla 1', 'Ventanilla 2'])
		expect(admin.boxes.list).toHaveBeenCalledTimes(1)
		expect(wrapper.text()).toContain('Guardado.')
	})

	it('saves a ventanilla whose helped unidades changed', async () => {
		admin.boxes.save.mockImplementation(async (id, body) => ({ id, ...body }))
		const wrapper = await mountView()
		await open(wrapper)

		await group(wrapper, 'Ventanilla 3').find('input[type="checkbox"]').element.click()
		await submit(wrapper)

		expect(admin.boxes.save.mock.calls).toEqual([[30, { name: 'Ventanilla 3', servicioIds: [1] }]])
	})

	const choice = (wrapper, name) => group(wrapper, name).find('select')
	const give = (wrapper, name, unidad) => choice(wrapper, name).findAll('option').find((option) => option.text() === unidad).setValue()
	const chosen = (wrapper, name) => choice(wrapper, name).element.selectedOptions[0].textContent.trim()

	it('offers "Pertenece a" only for a ventanilla that attends more than one, with those it attends and the open one chosen', async () => {
		admin.servicios.list.mockResolvedValue([FARMACIA, MUESTRAS, AZUL])
		const wrapper = await mountView()

		await open(wrapper)

		expect(choice(wrapper, 'Ventanilla 1').exists()).toBe(false)
		expect(group(wrapper, 'Ventanilla 3').find('label:has(select)').text()).toMatch(/^Pertenece a/)
		expect(choice(wrapper, 'Ventanilla 3').findAll('option').map((option) => option.text())).toEqual(['Farmacia', 'Toma de Muestras'])
		expect(chosen(wrapper, 'Ventanilla 3')).toBe('Farmacia')
	})

	it('saves the chosen unidad first, then the open one and the rest, and lists the ventanilla there', async () => {
		admin.servicios.list.mockResolvedValue([FARMACIA, MUESTRAS, AZUL])
		admin.boxes.list.mockResolvedValue([{ ...VENTANILLA3, servicioIds: [1, 2, 4] }])
		admin.boxes.save.mockImplementation(async (id, body) => ({ id, ...body }))
		const wrapper = await mountView()
		await open(wrapper)

		await give(wrapper, 'Ventanilla 3', 'Sector Azul')
		await submit(wrapper)

		expect(admin.boxes.save.mock.calls).toEqual([[30, { name: 'Ventanilla 3', servicioIds: [4, 1, 2] }]])
		// By name: Farmacia, Sector Azul, Toma de Muestras.
		expect(listed(wrapper)).toEqual([[], ['Ventanilla 3 También Farmacia, Toma de Muestras'], []])
		expect(groups(wrapper)).toEqual([])
	})

	it('goes back to the open unidad when the chosen one is unticked, and not when another is', async () => {
		admin.servicios.list.mockResolvedValue([FARMACIA, MUESTRAS, AZUL])
		admin.boxes.list.mockResolvedValue([{ ...VENTANILLA3, servicioIds: [1, 2, 4] }])
		const wrapper = await mountView()
		await open(wrapper)
		const [muestras, azul] = group(wrapper, 'Ventanilla 3').findAll('input[type="checkbox"]').map(({ element }) => element)

		await give(wrapper, 'Ventanilla 3', 'Toma de Muestras')
		azul.click()
		await flushPromises()
		expect(chosen(wrapper, 'Ventanilla 3')).toBe('Toma de Muestras')

		azul.click()
		await flushPromises()
		muestras.click()
		await flushPromises()
		expect(chosen(wrapper, 'Ventanilla 3')).toBe('Farmacia')

		muestras.click()
		await flushPromises()
		expect(chosen(wrapper, 'Ventanilla 3')).toBe('Farmacia')
	})

	it('names the ventanilla that no longer exists when saving it, and reads the lists again', async () => {
		admin.boxes.save.mockRejectedValue(refusal(404))
		const wrapper = await mountView()
		await open(wrapper)
		await nameOf(wrapper, 'Ventanilla 3').setValue('Preferente')

		await submit(wrapper)

		expect(wrapper.find('[role="alert"]').text()).toBe('Ventanilla 3 ya no existe.')
		expect(wrapper.text()).not.toContain('Guardado.')
		expect(admin.boxes.list).toHaveBeenCalledTimes(2)
	})

	it('asks before deleting, naming the stored ventanilla, with the focus on "Cancelar", which deletes nothing', async () => {
		const wrapper = await mountView()
		await open(wrapper)
		await nameOf(wrapper, 'Ventanilla 3').setValue('Otro nombre')

		await askToDelete(wrapper, 'Ventanilla 3')
		await flushPromises()

		expect(group(wrapper, 'Ventanilla 3').text()).toContain('¿Eliminar Ventanilla 3?')
		expect(document.activeElement.textContent.trim()).toBe('Cancelar')
		await button(wrapper, 'Cancelar').trigger('click')

		expect(group(wrapper, 'Ventanilla 3').text()).not.toContain('¿Eliminar')
		expect(admin.boxes.remove).not.toHaveBeenCalled()
	})

	it('deletes on "Sí, eliminar" and keeps what else was typed', async () => {
		admin.boxes.remove.mockResolvedValue({})
		const wrapper = await mountView()
		await open(wrapper)
		await nameOf(wrapper, 'Ventanilla 1').setValue('A medio editar')

		await confirmDeletion(wrapper, 'Ventanilla 3')

		expect(admin.boxes.remove).toHaveBeenCalledWith(30)
		expect(listed(wrapper)[0]).toEqual(['Ventanilla 1'])
		expect(groups(wrapper)).toEqual(['Ventanilla 1'])
		expect(nameOf(wrapper, 'Ventanilla 1').element.value).toBe('A medio editar')
		expect(wrapper.text()).toContain('Ventanilla eliminada.')
	})

	it('takes a proposed ventanilla away without asking the server', async () => {
		const wrapper = await mountView()
		await open(wrapper)
		await button(wrapper, 'Agregar ventanilla').trigger('click')

		await confirmDeletion(wrapper, 'Ventanilla 2')

		expect(admin.boxes.remove).not.toHaveBeenCalled()
		expect(groups(wrapper)).toEqual(['Ventanilla 1', 'Ventanilla 3'])
	})

	it('shows why a ventanilla that holds a turno was not deleted, and keeps it', async () => {
		admin.boxes.remove.mockRejectedValue(refusal(422, 'Esta ventanilla tiene un turno en curso.'))
		const wrapper = await mountView()
		await open(wrapper)

		await confirmDeletion(wrapper, 'Ventanilla 3')

		expect(wrapper.find('[role="alert"]').text()).toBe('Esta ventanilla tiene un turno en curso.')
		expect(groups(wrapper)).toEqual(['Ventanilla 1', 'Ventanilla 3'])
	})

	it('says a deleted ventanilla no longer existed, and drops it', async () => {
		admin.boxes.remove.mockRejectedValue(refusal(404))
		const wrapper = await mountView()
		await open(wrapper)

		await confirmDeletion(wrapper, 'Ventanilla 3')

		expect(wrapper.find('[role="alert"]').text()).toBe('Esta ventanilla ya no existe.')
		expect(groups(wrapper)).toEqual(['Ventanilla 1'])
		expect(listed(wrapper)[0]).toEqual(['Ventanilla 1'])
	})

	it.each([
		['deleted', () => admin.boxes.remove.mockResolvedValue({}), []],
		['refused', () => admin.boxes.remove.mockRejectedValue(refusal(422, 'Esta ventanilla tiene un turno en curso.')), ['No se pudo eliminar «Ventanilla 3» de «Farmacia». Esta ventanilla tiene un turno en curso.']],
	])('leaves another unidad opened meanwhile alone when the ventanilla is %s', async (_, answer, notices) => {
		const error = vi.fn()
		vi.stubGlobal('OCP', { Toast: { error } })
		answer()
		const wrapper = await mountView()
		await open(wrapper)
		await askToDelete(wrapper, 'Ventanilla 3')

		button(wrapper, 'Sí, eliminar').trigger('click')
		await open(wrapper, 'Toma de Muestras')
		await flushPromises()

		expect(groups(wrapper)).toEqual(['Ventanilla 2'])
		expect(wrapper.find('[role="alert"]').exists()).toBe(false)
		expect(wrapper.text()).not.toContain('Ventanilla eliminada.')
		expect(error.mock.calls.map(([notice]) => notice.textContent)).toEqual(notices)
	})

	it('"+ Ventanilla" creates the lowest number free at once, also in the open editor and past what it proposes', async () => {
		admin.boxes.save.mockImplementation(async (id, body) => ({ id: 70, ...body }))
		const wrapper = await mountView()
		await add(wrapper)
		expect(admin.boxes.save).toHaveBeenLastCalledWith(null, { name: 'Ventanilla 2', servicioIds: [1] })
		expect(listed(wrapper)[0]).toEqual(['Ventanilla 1', 'Ventanilla 2', 'Ventanilla 3 También Toma de Muestras'])
		expect(wrapper.find('aside').exists()).toBe(false)

		await open(wrapper)
		await button(wrapper, 'Agregar ventanilla').trigger('click')
		admin.boxes.save.mockImplementation(async (id, body) => ({ id: 80, ...body }))
		await add(wrapper)

		expect(admin.boxes.save).toHaveBeenLastCalledWith(null, { name: 'Ventanilla 5', servicioIds: [1] })
		expect(groups(wrapper)).toEqual(['Ventanilla 1', 'Ventanilla 2', 'Ventanilla 3', 'Ventanilla 4', 'Ventanilla 5'])
	})
})
