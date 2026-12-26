// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pollInView } from './pollInView.js'

/** The browser puts the tab behind another one, or brings it back. */
function hide(hidden) {
	Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
	document.dispatchEvent(new Event('visibilitychange'))
	return vi.advanceTimersByTimeAsync(0)
}

describe('pollInView', () => {
	let load
	let polling

	beforeEach(() => {
		vi.useFakeTimers()
		load = vi.fn().mockResolvedValue('answer')
	})
	afterEach(() => {
		polling.stop()
		hide(false)
		vi.useRealTimers()
	})

	const start = async (options) => {
		polling = pollInView({ load, onData: () => {}, every: 1000, ...options })
		await vi.advanceTimersByTimeAsync(0)
	}

	it('asks at once and then on the timer while the tab is in view', async () => {
		const onData = vi.fn()
		await start({ onData })
		expect(onData).toHaveBeenCalledWith('answer')

		await vi.advanceTimersByTimeAsync(999)
		expect(load).toHaveBeenCalledTimes(1)
		await vi.advanceTimersByTimeAsync(1)
		expect(load).toHaveBeenCalledTimes(2)
	})

	it('asks nothing while the tab is hidden, and once when it is back in view', async () => {
		await start()
		await hide(true)
		await vi.advanceTimersByTimeAsync(60000)
		expect(load).toHaveBeenCalledTimes(1)

		await hide(false)

		expect(load).toHaveBeenCalledTimes(2)
	})

	it('asks no sooner for a tab that leaves and comes back before its time', async () => {
		await start()
		await hide(true)
		await hide(false)
		await vi.advanceTimersByTimeAsync(999)

		expect(load).toHaveBeenCalledTimes(1)
	})

	it('asks nothing once stopped, although the tab comes back in view', async () => {
		await start()
		await hide(true)
		await vi.advanceTimersByTimeAsync(1000)
		polling.stop()

		await hide(false)
		await vi.advanceTimersByTimeAsync(60000)

		expect(load).toHaveBeenCalledTimes(1)
	})
})
