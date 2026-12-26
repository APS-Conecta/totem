import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api.js', async (importActual) => ({
	...(await importActual()),
	publicServicios: vi.fn(),
	admin: {
		servicios: { list: vi.fn() },
		totems: { list: vi.fn(), save: vi.fn(), remove: vi.fn(), testPrint: vi.fn() },
	},
}))

import TotemsView from './TotemsView.vue'
import { admin, publicServicios } from '../api.js'
import { stubLayout } from '../totem/test-helpers.js'
import { field } from './test-helpers.js'

const FARMACIA = { id: 1, name: 'Farmacia', prefix: 'FAR', color: '#0b6e4f', opens: '07:30', closes: '16:30', dailyQuota: null, active: true }
const MUESTRAS = { id: 2, name: 'Toma de Muestras', prefix: 'MUE', color: '#7a3e9d', opens: '07:30', closes: '10:30', dailyQuota: 80, active: false }
// What the totem's own page is given: only the active unidades.
const onTotem = (id, name) => ({ id, name, prefix: name.slice(0, 3).toUpperCase(), color: '#0b6e4f', opens: '07:30', closes: '16:30', isOpen: true, waiting: 2 })
const OFFERED = [onTotem(1, 'Farmacia'), onTotem(3, 'Vacunatorio')]
const at = (hour, minute) => Math.floor(new Date(2026, 9, 19, hour, minute).getTime() / 1000)
const ENTRADA = { id: 4, slug: 'entrada', name: 'Entrada', servicioIds: [], printerHost: '192.168.1.50', printerPort: 9100, printerOk: true, printerCheckedAt: at(10, 32) }
const SUR = { id: 5, slug: 'sala-sur', name: 'Sala sur', servicioIds: [1], printerHost: '192.168.1.51', printerPort: 9101, printerOk: false, printerCheckedAt: at(9, 58) }
const PASILLO = { id: 6, slug: 'pasillo', name: 'Pasillo', servicioIds: [1, 2], printerHost: null, printerPort: 9100, printerOk: null, printerCheckedAt: null }
const NUEVA = { id: 7, slug: 'nueva', name: 'Nueva', servicioIds: [], printerHost: '192.168.1.60', printerPort: 9100, printerOk: null, printerCheckedAt: null }

async function mountView() {
	const wrapper = mount(TotemsView, { attachTo: document.body })
	await flushPromises()
	return wrapper
}

async function pick(wrapper, name) {
	await wrapper.get(`button[aria-label="Editar ${name}"]`).trigger('click')
}

const button = (wrapper, text) => wrapper.findAll('button').find((candidate) => candidate.text() === text)
const openNew = (wrapper) => button(wrapper, 'Nuevo tótem').trigger('click')
const tiles = (wrapper) => wrapper.findAll('article')
const tile = (wrapper, name) => tiles(wrapper).find((candidate) => candidate.get('h3').text() === name)
/** What a tile says of its tótem: its name, then each fact as [name, value]. */
const facts = (article) => [article.get('h3').text(), ...article.findAll('dt').map((dt) => [dt.text(), dt.element.nextElementSibling.textContent.trim()])]
/** Type into the control a visible label names. */
const fill = (wrapper, label, value) => wrapper.find(`#${field(wrapper, label).id}`).setValue(value)

stubLayout()
enableAutoUnmount(afterEach)

beforeEach(() => {
	vi.clearAllMocks()
	document.body.innerHTML = ''
	admin.servicios.list.mockResolvedValue([FARMACIA, MUESTRAS])
	admin.totems.list.mockResolvedValue([ENTRADA, SUR, PASILLO])
	publicServicios.mockResolvedValue(OFFERED)
})

describe('TotemsView list', () => {
	it('lists each tótem with the unidades it offers, its printer and how the last print went', async () => {
		const wrapper = await mountView()

		const address = (slug) => ['Dirección', expect.stringMatching(new RegExp(`^${window.location.origin}/.*/apps/totem/totem/${slug}$`))]
		expect(tiles(wrapper).map(facts)).toEqual([
			['Entrada', ['Ofrece', 'Todas las unidades'], ['Impresora', '192.168.1.50'], ['Última impresión', 'Imprimió a las 10:32'], address('entrada')],
			['Sala sur', ['Ofrece', 'Farmacia'], ['Impresora', '192.168.1.51:9101'], ['Última impresión', 'No respondió a las 09:58'], address('sala-sur')],
			['Pasillo', ['Ofrece', 'Farmacia, Toma de Muestras'], ['Impresora', 'Imprime el navegador'], address('pasillo')],
		])
	})

	it('says a printer was never tried, and marks one that did not answer', async () => {
		admin.totems.list.mockResolvedValue([NUEVA, SUR])

		const wrapper = await mountView()

		expect(facts(tile(wrapper, 'Nueva'))).toContainEqual(['Última impresión', 'Sin probar'])
		expect(tile(wrapper, 'Sala sur').find('.totem-status--bad').text()).toBe('No respondió a las 09:58')
		expect(tile(wrapper, 'Nueva').find('.totem-status--bad').exists()).toBe(false)
	})
})

describe('TotemsView loading', () => {
	it('tells the admin when the list could not be loaded', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {})
		admin.totems.list.mockRejectedValue(new Error('Network Error'))

		const wrapper = await mountView()

		expect(wrapper.find('[role="alert"]').text()).toBe('No se pudo cargar la lista de tótems.')
	})

	it('invites the admin to create the first one, in the masculine', async () => {
		admin.totems.list.mockResolvedValue([])

		const wrapper = await mountView()

		expect(wrapper.text()).toContain('Todavía no hay tótems. Completa el formulario para crear el primero.')
	})
})

describe('TotemsView section', () => {
	it('titles the page Tótems and keeps the form closed until one is picked or a new one is asked for', async () => {
		const wrapper = await mountView()

		expect(wrapper.find('h2').text()).toBe('Tótems')
		expect(wrapper.find('aside').exists()).toBe(false)
	})

	it('opens an empty form in the sidebar for "Nuevo tótem"', async () => {
		const wrapper = await mountView()

		await openNew(wrapper)

		expect(wrapper.find('aside h2').text()).toBe('Nuevo tótem')
		expect(field(wrapper, 'Nombre').value).toBe('')
	})

	it('opens the picked tótem in the sidebar, named for it', async () => {
		const wrapper = await mountView()

		await pick(wrapper, 'Sala sur')

		expect(wrapper.find('aside h2').text()).toBe('Sala sur')
		expect(wrapper.find('aside').text()).toContain('Editar tótem')
	})

	it('closes the sidebar with its own close button', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)

		await wrapper.find('aside button[aria-label]').trigger('click')

		expect(wrapper.find('aside').exists()).toBe(false)
	})
})

describe('TotemsView form', () => {
	it('offers the name, a checkbox for every unidad, and the printer address and port', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)

		expect(field(wrapper, 'Nombre').maxLength).toBe(32)
		expect(wrapper.find('fieldset legend').text()).toBe('Unidades que ofrece (ninguna marcada = todas)')
		expect(wrapper.findAll('fieldset input[type="checkbox"]')).toHaveLength(2)
		expect(field(wrapper, 'Dirección de la impresora').type).toBe('text')
		expect(field(wrapper, 'Dirección de la impresora').value).toBe('')
		expect(field(wrapper, 'Puerto').type).toBe('number')
		expect(field(wrapper, 'Puerto').value).toBe('9100')
		expect(wrapper.find('button[type="submit"]').text()).toBe('Guardar tótem')
	})

	it('explains where a printer may be and what no address means', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)

		expect(wrapper.find('aside').text()).toContain('red de la clínica')
		expect(wrapper.find('aside').text()).toContain('Sin dirección, imprime el navegador del tótem.')
	})

	it('loads a picked tótem into the form, printer included', async () => {
		const wrapper = await mountView()

		await pick(wrapper, 'Sala sur')

		expect(field(wrapper, 'Nombre').value).toBe('Sala sur')
		expect(field(wrapper, 'Dirección de la impresora').value).toBe('192.168.1.51')
		expect(field(wrapper, 'Puerto').value).toBe('9101')
		expect(field(wrapper, 'Farmacia').checked).toBe(true)
		expect(field(wrapper, 'Toma de Muestras').checked).toBe(false)
	})

	it('shows an empty address for a tótem without a printer', async () => {
		const wrapper = await mountView()

		await pick(wrapper, 'Pasillo')

		expect(field(wrapper, 'Dirección de la impresora').value).toBe('')
	})

	it('"Nuevo tótem" clears the form back to a new one', async () => {
		const wrapper = await mountView()
		await pick(wrapper, 'Sala sur')

		await openNew(wrapper)

		expect(field(wrapper, 'Nombre').value).toBe('')
		expect(field(wrapper, 'Dirección de la impresora').value).toBe('')
		expect(field(wrapper, 'Puerto').value).toBe('9100')
	})
})

describe('TotemsView saving', () => {
	async function submit(wrapper) {
		await wrapper.find('form').trigger('submit')
		await flushPromises()
	}

	it('creates a tótem with its unidades and printer, puts it in the list with no second read and says "Guardado."', async () => {
		admin.totems.save.mockResolvedValue({ ...NUEVA, name: 'Nueva' })
		const wrapper = await mountView()
		await openNew(wrapper)
		await fill(wrapper, 'Nombre', 'Nueva')
		await fill(wrapper, 'Dirección de la impresora', '192.168.1.60')
		await field(wrapper, 'Farmacia').click()
		admin.totems.list.mockClear()
		const before = tiles(wrapper).length

		await submit(wrapper)

		expect(admin.totems.save).toHaveBeenCalledWith(null, { name: 'Nueva', servicioIds: [1], printerHost: '192.168.1.60', printerPort: 9100 })
		expect(admin.totems.list).not.toHaveBeenCalled()
		expect(tiles(wrapper)).toHaveLength(before + 1)
		expect(wrapper.text()).toContain('Guardado.')
	})

	it('sends no printer address when the field is left empty, which means the browser prints', async () => {
		admin.totems.save.mockResolvedValue(PASILLO)
		const wrapper = await mountView()
		await openNew(wrapper)
		await fill(wrapper, 'Nombre', 'Pasillo')

		await submit(wrapper)

		expect(admin.totems.save).toHaveBeenCalledWith(null, expect.objectContaining({ printerHost: '' }))
	})

	it('updates a picked tótem under its id', async () => {
		admin.totems.save.mockResolvedValue(SUR)
		const wrapper = await mountView()
		await pick(wrapper, 'Sala sur')
		await fill(wrapper, 'Puerto', '9102')

		await submit(wrapper)

		expect(admin.totems.save).toHaveBeenCalledWith(5, { name: 'Sala sur', servicioIds: [1], printerHost: '192.168.1.51', printerPort: 9102 })
	})

	it('shows the sentence of a refusal next to the form and does not claim it saved', async () => {
		admin.totems.save.mockRejectedValue({ response: { status: 422, data: { message: 'La impresora debe estar en la red de la clínica (direcciones 10.x, 172.16 a 172.31 o 192.168.x).' } } })
		const wrapper = await mountView()
		await openNew(wrapper)
		await fill(wrapper, 'Nombre', 'Entrada')
		await fill(wrapper, 'Dirección de la impresora', '8.8.8.8')

		await submit(wrapper)

		expect(wrapper.find('[role="alert"]').text()).toContain('red de la clínica')
		expect(wrapper.text()).not.toContain('Guardado.')
	})

	it('says the tótem no longer exists on a 404, and refreshes the list', async () => {
		admin.totems.save.mockRejectedValue({ response: { status: 404 } })
		const wrapper = await mountView()
		await pick(wrapper, 'Entrada')
		admin.totems.list.mockClear()

		await submit(wrapper)

		expect(wrapper.find('[role="alert"]').text()).toBe('Este tótem ya no existe.')
		expect(admin.totems.list).toHaveBeenCalledTimes(1)
	})

	it('keeps editing the tótem it just created, so saving again updates', async () => {
		admin.totems.save.mockResolvedValue(NUEVA)
		const wrapper = await mountView()
		await openNew(wrapper)
		await fill(wrapper, 'Nombre', 'Nueva')
		await submit(wrapper)

		await submit(wrapper)

		expect(admin.totems.save).toHaveBeenNthCalledWith(1, null, expect.anything())
		expect(admin.totems.save).toHaveBeenNthCalledWith(2, 7, expect.anything())
	})
})

describe('TotemsView printer status and test print', () => {
	it('shows how the last print went for a tótem with a printer', async () => {
		const wrapper = await mountView()

		await pick(wrapper, 'Sala sur')

		expect(wrapper.find('aside').text()).toContain('No respondió a las 09:58')
	})

	it('offers "Probar impresión" only for a saved tótem that has a printer', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)
		expect(button(wrapper, 'Probar impresión')).toBeUndefined()

		await pick(wrapper, 'Pasillo')
		expect(button(wrapper, 'Probar impresión')).toBeUndefined()

		await pick(wrapper, 'Entrada')
		expect(button(wrapper, 'Probar impresión')).toBeDefined()
	})

	it('prints a sample ticket and says where it went', async () => {
		admin.totems.testPrint.mockResolvedValue({ printed: true, totem: { ...ENTRADA, printerOk: true } })
		const wrapper = await mountView()
		await pick(wrapper, 'Entrada')
		admin.totems.list.mockClear()

		await button(wrapper, 'Probar impresión').trigger('click')
		await flushPromises()

		expect(admin.totems.testPrint).toHaveBeenCalledWith(4)
		expect(wrapper.find('[role="status"]').text()).toBe('Ticket de prueba enviado a 192.168.1.50:9100.')
		expect(admin.totems.list).toHaveBeenCalledTimes(1)
	})

	it('says what to check when the printer did not answer, and refreshes the status in the list', async () => {
		admin.totems.testPrint.mockResolvedValue({ printed: false, totem: { ...ENTRADA, printerOk: false, printerCheckedAt: at(11, 5) } })
		const wrapper = await mountView()
		await pick(wrapper, 'Entrada')

		await button(wrapper, 'Probar impresión').trigger('click')
		await flushPromises()

		expect(wrapper.find('[role="alert"]').text()).toBe('No se pudo imprimir: la impresora no respondió. Revisa que esté encendida y conectada a la red.')
		expect(wrapper.text()).not.toContain('Ticket de prueba enviado')
	})

	it('shows the server sentence when the test print is refused', async () => {
		admin.totems.testPrint.mockRejectedValue({ response: { status: 422, data: { message: 'Este tótem no tiene impresora de red. Escribe su dirección y guarda.' } } })
		const wrapper = await mountView()
		await pick(wrapper, 'Entrada')

		await button(wrapper, 'Probar impresión').trigger('click')
		await flushPromises()

		expect(wrapper.find('[role="alert"]').text()).toContain('no tiene impresora de red')
	})
})

describe('TotemsView small view', () => {
	const screenOf = (wrapper, name) => tile(wrapper, name).get('[inert]')
	const offered = (wrapper, name) => screenOf(wrapper, name).findAll('.t-card .name').map((card) => card.text())

	it('shows each tótem the unidades of its own list, from one request that names no tótem', async () => {
		const wrapper = await mountView()

		expect(offered(wrapper, 'Entrada')).toEqual(['Farmacia', 'Vacunatorio'])
		expect(offered(wrapper, 'Sala sur')).toEqual(['Farmacia'])
		expect(publicServicios.mock.calls).toEqual([[null]])
	})

	it('follows the unidades that are saved, with no request', async () => {
		admin.totems.save.mockResolvedValue({ ...SUR, servicioIds: [3] })
		const wrapper = await mountView()
		await pick(wrapper, 'Sala sur')

		await wrapper.find('form').trigger('submit')
		await flushPromises()

		expect(offered(wrapper, 'Sala sur')).toEqual(['Vacunatorio'])
		expect(publicServicios).toHaveBeenCalledTimes(1)
	})

	it('says that no unidad is offered only once the server has given its list', async () => {
		let answer
		publicServicios.mockReturnValue(new Promise((resolve) => {
			answer = resolve
		}))
		const wrapper = await mountView()
		expect(screenOf(wrapper, 'Entrada').text()).not.toContain('Aún no hay unidades')

		answer([])
		await flushPromises()

		expect(screenOf(wrapper, 'Entrada').text()).toContain('Aún no hay unidades')
	})

	it('says «Sin conexión» while the server cannot be reached', async () => {
		publicServicios.mockRejectedValue(new Error('Network Error'))

		const wrapper = await mountView()

		expect(screenOf(wrapper, 'Entrada').text()).toContain('Sin conexión')
	})
})

describe('TotemsView deleting', () => {
	it('offers "Eliminar tótem" only for one that already exists, and asks inline first', async () => {
		const wrapper = await mountView()
		await openNew(wrapper)
		expect(button(wrapper, 'Eliminar tótem')).toBeUndefined()

		await pick(wrapper, 'Sala sur')
		await button(wrapper, 'Eliminar tótem').trigger('click')

		expect(wrapper.text()).toContain('¿Eliminar Sala sur?')
		expect(button(wrapper, 'Sí, eliminar')).toBeDefined()
		expect(admin.totems.remove).not.toHaveBeenCalled()
	})

	it('deletes on "Sí, eliminar", refreshes the list, clears the form and says so', async () => {
		admin.totems.remove.mockResolvedValue({})
		const wrapper = await mountView()
		await pick(wrapper, 'Sala sur')
		await button(wrapper, 'Eliminar tótem').trigger('click')
		admin.totems.list.mockClear()

		await button(wrapper, 'Sí, eliminar').trigger('click')
		await flushPromises()

		expect(admin.totems.remove).toHaveBeenCalledWith(5)
		expect(admin.totems.list).toHaveBeenCalledTimes(1)
		expect(wrapper.text()).toContain('Tótem eliminado.')
		expect(field(wrapper, 'Nombre').value).toBe('')
	})

	it('says the tótem no longer exists on a 404, and refreshes the list', async () => {
		admin.totems.remove.mockRejectedValue({ response: { status: 404 } })
		const wrapper = await mountView()
		await pick(wrapper, 'Sala sur')
		await button(wrapper, 'Eliminar tótem').trigger('click')
		admin.totems.list.mockClear()

		await button(wrapper, 'Sí, eliminar').trigger('click')
		await flushPromises()

		expect(wrapper.find('[role="alert"]').text()).toBe('Este tótem ya no existe.')
		expect(admin.totems.list).toHaveBeenCalledTimes(1)
	})
})
