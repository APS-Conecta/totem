// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

/** More design pixels than any style lets a fitted text take: the style caps `--f` with its own largest size. */
const LARGEST = 256

/**
 * Sets `--f` on `el`, the largest whole number of design pixels at which it fits inside its parent. The parent takes
 * its room from the layout, never from `el`, and has no padding.
 *
 * @param {HTMLElement} el The text, whose style sizes it from `--f`.
 */
function fit(el) {
	const fits = (size) => {
		el.style.setProperty('--f', size)
		return el.scrollWidth <= el.clientWidth && el.offsetHeight <= el.parentElement.clientHeight
	}
	let low = 1
	let high = LARGEST
	while (low < high) {
		const middle = Math.ceil((low + high) / 2)
		if (fits(middle)) {
			low = middle
		} else {
			high = middle - 1
		}
	}
	el.style.setProperty('--f', low)
}

const observers = new WeakMap()

/** `v-fit`: keeps a text at the largest size that fits its parent, whatever its words, its room or its font become. */
export const vFit = {
	mounted(el) {
		const observer = new ResizeObserver(() => fit(el))
		observer.observe(el.parentElement)
		observers.set(el, observer)
		fit(el)
		document.fonts.ready.then(() => fit(el))
	},
	updated: fit,
	unmounted(el) {
		observers.get(el).disconnect()
	},
}
