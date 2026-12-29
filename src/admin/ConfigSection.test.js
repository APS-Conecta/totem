import { mount } from '@vue/test-utils'
// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick, reactive } from 'vue'
import ConfigSection from './ConfigSection.vue'

const SLOTS = { list: '<table id="the-list" />', form: '<form id="the-form" />' }
let wrapper

function section(props = {}) {
	wrapper = mount(ConfigSection, {
		attachTo: document.body,
		props: { title: 'Unidades', subtitle: 'Las unidades del CESFAM.', newLabel: 'Nueva unidad', ...props },
		slots: SLOTS,
	})
	return wrapper
}

afterEach(() => {
	wrapper?.unmount()
	wrapper = undefined
	document.body.innerHTML = ''
})

describe('a configuration section', () => {
	it('titles the page and says what the list is for', () => {
		section()

		expect(wrapper.find('h2').text()).toBe('Unidades')
		expect(wrapper.find('.totem-pane__titles p').text()).toBe('Las unidades del CESFAM.')
	})

	it('gives the list its width back while the sidebar is open', async () => {
		section()
		expect(wrapper.find('.totem-pane').classes()).not.toContain('totem-pane--docked')

		await wrapper.setProps({ editing: true })

		expect(wrapper.find('.totem-pane').classes()).toContain('totem-pane--docked')
	})

	it('shows the list, and asks for a new record with one primary button', async () => {
		section()

		expect(wrapper.find('#the-list').exists()).toBe(true)
		const add = wrapper.find('.totem-pane__acts button')
		expect(add.text()).toBe('Nueva unidad')
		expect(add.classes()).toContain('button-vue--primary')

		await add.trigger('click')
		expect(wrapper.emitted('new')).toHaveLength(1)
	})
})

describe('the sidebar of a configuration section', () => {
	it('is closed until a record is being edited', () => {
		section()

		expect(wrapper.find('aside').exists()).toBe(false)
		expect(wrapper.find('#the-form').exists()).toBe(false)
	})

	it('holds the form, named for the record, while one is being edited', () => {
		section({ editing: true, sidebarName: 'Farmacia', sidebarSubname: 'Editar unidad' })

		const aside = wrapper.find('aside')
		expect(aside.find('h2').text()).toBe('Farmacia')
		expect(aside.text()).toContain('Editar unidad')
		expect(aside.find('#the-form').exists()).toBe(true)
	})

	it('pads the form away from the edges of the sidebar', () => {
		section({ editing: true, sidebarName: 'Farmacia' })

		expect(wrapper.find('aside .totem-side #the-form').exists()).toBe(true)
	})

	it('asks to close from its own close button', async () => {
		section({ editing: true, sidebarName: 'Farmacia' })

		await wrapper.find('aside button[aria-label]').trigger('click')

		expect(wrapper.emitted('close')).toHaveLength(1)
	})
})

describe('the first item of a configuration section', () => {
	/** A section on a window `width` wide whose list, empty at first, holds a button for each of `records`. */
	function listed(width, records = reactive([])) {
		vi.stubGlobal('innerWidth', width)
		const picked = []
		wrapper = mount({
			components: { ConfigSection },
			data: () => ({ records, editing: false }),
			methods: {
				pick(record) {
					picked.push(record)
					this.editing = true
				},
			},
			template: `<ConfigSection title="Unidades" newLabel="Nueva unidad" :editing="editing" @new="editing = true" @close="editing = false">
				<template #list><p v-if="!records.length" /><button v-for="record in records" :key="record" :aria-pressed="String(editing)" @click="pick(record)" /></template>
			</ConfigSection>`,
		}, { attachTo: document.body })
		return { picked, records }
	}

	afterEach(() => vi.unstubAllGlobals())

	it('opens by itself once the list arrives, on a window wider than 1180 px', async () => {
		const { picked, records } = listed(1181)
		expect(picked).toEqual([])

		records.push('Farmacia', 'SOME')
		await nextTick()

		expect(picked).toEqual(['Farmacia'])
	})

	it('opens when the list is there from the start', () => {
		expect(listed(1181, reactive(['Farmacia'])).picked).toEqual(['Farmacia'])
	})

	it('is a unidad, not the ventanilla its tile lists before its own button', () => {
		vi.stubGlobal('innerWidth', 1181)
		const picked = []
		wrapper = mount(ConfigSection, {
			attachTo: document.body,
			props: { title: 'Unidades', newLabel: 'Nueva unidad' },
			slots: { list: () => [h('ul', h('li', h('button', { 'aria-pressed': 'false', onClick: () => picked.push('Ventanilla 1') }))), h('button', { 'aria-pressed': 'false', onClick: () => picked.push('Farmacia') })] },
		})

		expect(picked).toEqual(['Farmacia'])
	})

	it('stays closed at 1180 px, also when the window grows and the list changes', async () => {
		const { picked, records } = listed(1180)
		records.push('Farmacia')
		await nextTick()

		vi.stubGlobal('innerWidth', 1400)
		records.push('SOME')
		await nextTick()

		expect(picked).toEqual([])
	})

	it('stays closed once closed, although the list changes', async () => {
		const { picked, records } = listed(1181, reactive(['Farmacia']))
		await nextTick()
		await wrapper.find('aside button[aria-label]').trigger('click')

		records.push('SOME')
		await nextTick()

		expect(picked).toEqual(['Farmacia'])
		expect(wrapper.find('aside').exists()).toBe(false)
	})

	it('leaves alone the new record somebody opened before the list arrived', async () => {
		const { picked, records } = listed(1181)
		await wrapper.find('.totem-pane__acts button').trigger('click')

		records.push('Farmacia')
		await nextTick()

		expect(picked).toEqual([])
	})
})
