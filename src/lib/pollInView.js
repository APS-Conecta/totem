// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

import { poll } from './poll.js'

/**
 * `poll` for a view on a page that people leave open: while the browser's tab is hidden it asks nothing, and a tab
 * that comes back into view asks at once when its time is over, never sooner.
 *
 * @param {object} options What `poll` takes.
 * @param {Function} options.load
 */
export function pollInView({ load, ...options }) {
	let look = () => {}
	const inView = () => new Promise((resolve) => {
		look = () => {
			if (!document.hidden) {
				resolve()
			}
		}
		look()
	})
	const onChange = () => look()
	document.addEventListener('visibilitychange', onChange)
	const polling = poll({ ...options, load: () => inView().then(load) })

	return {
		stop() {
			document.removeEventListener('visibilitychange', onChange)
			polling.stop()
		},
	}
}
