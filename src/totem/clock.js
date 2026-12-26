// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

import { computed, onBeforeUnmount, ref } from 'vue'

export const pad = (n) => String(n).padStart(2, '0')

/**
 * The time of day of `date`, HH:MM.
 *
 * @param {Date} date
 */
export const timeOf = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`

/** The time of day a totem's screen shows, kept while the component that asks for it is mounted. */
export function useClock() {
	const now = ref(new Date())
	const timer = setInterval(() => {
		now.value = new Date()
	}, 20000)
	onBeforeUnmount(() => clearInterval(timer))
	return computed(() => timeOf(now.value))
}
