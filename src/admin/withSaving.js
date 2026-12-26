// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

import { admin } from '../api.js'
import { isGone, reasonFor } from './reason.js'

/**
 * How the four configuration forms save, and what they say about it (SaveButton, FormOutcome). The view brings
 * `form` (its `id` is null until the record exists), `formOf(record)`, `load()`, and its records under the name
 * they have in `admin`.
 */
export default {
	data() {
		return { error: '', notice: '', isSaved: false, sending: [] }
	},

	computed: {
		/** True while the open record's save has no answer yet. */
		saving() {
			return this.sending.some(this.isOpen)
		},
	},

	methods: {
		forgetOutcome() {
			this.error = ''
			this.notice = ''
			this.isSaved = false
		},

		/**
		 * Whether the open form is the one that was sent, or the same record picked again since.
		 *
		 * @param sent
		 */
		isOpen(sent) {
			return this.form === sent || (sent.id !== null && this.form.id === sent.id)
		},

		/**
		 * Send the open form once and put the answer in the list. An answer that arrives once another record is
		 * open changes the list only.
		 *
		 * @param plural the records' name in `admin` and in the view ("boxes")
		 * @param record what to send, under its id (null creates it)
		 * @param record.id
		 * @param sentences what `reasonFor` says when the server gives no reason
		 */
		async saveForm(plural, { id, ...body }, sentences) {
			// The disabled button stops a second press only once the page has redrawn.
			if (this.saving) {
				return
			}
			this.forgetOutcome()
			const sent = this.form
			this.sending.push(sent)
			try {
				const stored = await admin[plural].save(id, body)
				// By name, then id, as the server lists them.
				this[plural] = [...this[plural].filter((record) => record.id !== stored.id), stored]
					.sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id - b.id)
				if (this.isOpen(sent)) {
					this.form = this.formOf(stored)
					this.isSaved = true
				}
			} catch (error) {
				const reason = await reasonFor(error, sentences)
				if (this.isOpen(sent)) {
					this.error = reason
				}
				if (isGone(error)) {
					await this.load()
				}
			} finally {
				this.sending = this.sending.filter((form) => form !== sent)
			}
		},
	},
}
