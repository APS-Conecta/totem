// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFeed } from '../api.js'

const KEEP = 200

/**
 * The feed of a pantalla, each time read on from where the last answer ended.
 *
 * @param {string} slug
 * @return {Function} Asks once: the feed's answer (DisplayFeed) and `calls`, every llamado of its Día read so far,
 *   oldest first.
 */
export function feedReader(slug) {
	let cursor = 0
	let day = null
	let calls = []
	return async () => {
		const data = await readFeed(slug, cursor)
		calls = [...(data.day === day ? calls : []), ...data.llamados].slice(-KEEP)
		cursor = data.cursor
		day = data.day
		return { ...data, calls }
	}
}

/**
 * Why an ask of a pantalla or a tótem got no answer it can use: 'missing' when the app says that the address is of none,
 * with a sentence beside its 404, else 'offline'. With the app switched off, Nextcloud answers a 404 page of its own.
 *
 * @param {Error} error
 */
export const failureOf = (error) => error.response?.status === 404 && error.response.data?.message ? 'missing' : 'offline'
