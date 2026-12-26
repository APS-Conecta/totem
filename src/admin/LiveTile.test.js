// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LiveTile from './LiveTile.vue'

const URL = 'https://ejemplo.cl/apps/totem/display/central'
const stubClipboard = (writeText) => Object.defineProperty(window.navigator, 'clipboard', { value: writeText && { writeText }, configurable: true })
const open = (props) => mount(LiveTile, { props: { name: 'Central', url: URL, ...props }, slots: { screen: '<p>FAR-G-001</p>', facts: '<dt>Muestra</dt><dd>Farmacia</dd>' } })
const button = (wrapper, text) => wrapper.findAll('button').find((candidate) => candidate.text() === text)

beforeEach(() => stubClipboard(vi.fn().mockResolvedValue()))

describe('LiveTile', () => {
	it('is an article of that name, whose small view nobody can touch, tab to or hear', () => {
		const wrapper = open()

		expect(wrapper.attributes('aria-labelledby')).toBe(wrapper.get('h3').attributes('id'))
		expect(wrapper.get('h3').text()).toBe('Central')
		expect(wrapper.get('[inert]').text()).toBe('FAR-G-001')
		expect(wrapper.findAll('dd').map((fact) => fact.text())).toEqual(['Farmacia', URL])
	})

	it('opens the address in a new tab', () => {
		const link = open().get('a')

		expect(link.text()).toBe('Abrir')
		expect(link.attributes()).toMatchObject({ href: URL, target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Abrir Central' })
	})

	it('says on «Editar» whether its editor is open, and asks for it', async () => {
		const wrapper = open()
		const edit = button(wrapper, 'Editar')
		expect(edit.attributes()).toMatchObject({ 'aria-label': 'Editar Central', 'aria-pressed': 'false' })

		await edit.trigger('click')
		await wrapper.setProps({ editing: true })

		expect(wrapper.emitted('edit')).toHaveLength(1)
		expect(edit.attributes('aria-pressed')).toBe('true')
		expect(wrapper.classes()).toContain('totem-tile--selected')
	})

	it('copies exactly the address and says so', async () => {
		const wrapper = open()

		await button(wrapper, 'Copiar dirección').trigger('click')
		await flushPromises()

		expect(window.navigator.clipboard.writeText.mock.calls).toEqual([[URL]])
		expect(button(wrapper, 'Copiado')).toBeDefined()
	})

	it.each([
		['refuses', vi.fn().mockRejectedValue(new Error('denied'))],
		['has no clipboard, as on an address without https', undefined],
	])('says so on the button when the browser %s', async (_, writeText) => {
		stubClipboard(writeText)
		const wrapper = open()

		await button(wrapper, 'Copiar dirección').trigger('click')
		await flushPromises()

		expect(button(wrapper, 'No se pudo copiar')).toBeDefined()
		expect(button(wrapper, 'Copiado')).toBeUndefined()
	})
})
