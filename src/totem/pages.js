// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

/** The cards one screen of the totem holds. */
export const PAGE_SIZE = 6

/**
 * How many screens the cards of `servicios` take: one at least.
 *
 * @param {Array} servicios
 */
export const pagesOf = (servicios) => Math.max(1, Math.ceil(servicios.length / PAGE_SIZE))
