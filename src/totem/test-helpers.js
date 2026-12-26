// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

// Shared by the component tests that show a servicio card; not part of the bundle.

/** jsdom lays nothing out and loads no font: gives it what `fit.js` asks a browser for, with nothing ever changing. */
export function stubLayout() {
	window.ResizeObserver = class {
		observe() {}
		disconnect() {}
	}
	document.fonts = { ready: Promise.resolve() }
}
