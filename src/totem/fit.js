// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

/** More design pixels than any style lets a fitted text take: the style caps `--f` with its own largest size. */
const LARGEST = 256

/** A word too long for its line at this many design pixels breaks, as nobody reads a smaller one from where they stand. */
const SMALLEST = 18

/**
 * Sets `--f` on `el`, the largest whole number of design pixels at which it fits inside its parent. The parent takes
 * its room from the layout, or grows with `el` up to a limit, and has no padding; or it grows with `el` without a limit,
 * with or without padding, and `el` has a width of its own.
 *
 * @param {HTMLElement} el The text, whose style sizes it from `--f`.
 */
function fit(el) {
	const fits = (size) => {
		el.style.setProperty('--f', size)
		return el.scrollWidth <= el.clientWidth && el.offsetHeight <= el.parentElement.clientHeight
	}
	const largest = () => {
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
		return low
	}
	el.style.overflowWrap = ''
	if (largest() < SMALLEST) {
		el.style.overflowWrap = 'anywhere'
		largest()
	}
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
