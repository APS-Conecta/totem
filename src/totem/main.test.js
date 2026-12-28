// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { stubLayout } from './test-helpers.js'

vi.mock('../api.js', async (importOriginal) => ({
	...(await importOriginal()),
	publicServicios: vi.fn().mockResolvedValue([{ id: 1, name: 'Farmacia', prefix: 'FAR', color: '#1b6ec2' }]),
	issueTurno: vi.fn(),
}))
vi.mock('../lib/public-path.js', () => ({}))

describe('the totem entry', () => {
	beforeEach(() => {
		stubLayout()
		document.body.innerHTML = '<div id="totem-totem"><div class="aps-startup"></div></div>'
	})

	it('replaces the startup screen of the page with the totem', async () => {
		const mount = document.getElementById('totem-totem')
		expect(mount.querySelector('.aps-startup')).not.toBeNull()

		await import('./main.js')
		await flushPromises()

		expect(mount.querySelector('.aps-startup')).toBeNull()
		expect(mount.textContent).toContain('Toca la unidad a la que vienes')
		expect(mount.textContent).toContain('Farmacia')
	})
})
