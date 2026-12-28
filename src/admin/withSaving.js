// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

import { admin } from '../api.js'
import { isGone, reasonFor } from './reason.js'

/**
 * How the three configuration forms save, and what they say about it and about any other failure of theirs
 * (SaveButton, FormOutcome). The view brings
 * `form` (its `id` is null until the record exists), `editing` (whether that form is on screen), `formOf(record)`,
 * `load()`, and its records under the name they have in `admin`.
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

	/** Leaving the section takes its form off the screen, and a save may still be on its way. */
	unmounted() {
		this.editing = false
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
		 * Put a record the server answered in its list.
		 *
		 * @param plural the records' name in `admin` and in the view ("boxes")
		 * @param stored
		 */
		putInList(plural, stored) {
			// By name, then id, as the server lists them.
			this[plural] = [...this[plural].filter((record) => record.id !== stored.id), stored]
				.sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id - b.id)
		},

		/**
		 * Say why something a form asked for failed: in that form while it is on screen, and otherwise as a notice.
		 *
		 * @param sent the form
		 * @param reason
		 * @param fallback the sentence that only repeats what `undone` says, which the notice leaves out
		 * @param undone what the notice says could not be done, with the record's name ("eliminar «Sala 1»")
		 */
		tellFailure(sent, reason, fallback, undone) {
			if (this.editing && this.isOpen(sent)) {
				this.error = reason
				return
			}
			const textContent = `No se pudo ${undone}.${reason === fallback ? '' : ` ${reason}`}`
			// An element, since Nextcloud's toast parses a string as HTML: tags typed in a name would be lost.
			window.OCP.Toast.error(Object.assign(document.createElement('span'), { textContent }))
		},

		/**
		 * Send the open form once and put the answer in the list. An answer that arrives once another record is
		 * open changes the list only. `tellFailure` says what was not saved.
		 *
		 * @param plural the records' name in `admin` and in the view ("boxes")
		 * @param record what to send, under its id (null creates it)
		 * @param record.id
		 * @param sentences what `reasonFor` says when the server gives no reason; `record` is what the notice names, the
		 * record itself unless given
		 * @param saveRest sends what else the form holds, once the server has answered with the stored record
		 */
		async saveForm(plural, { id, ...body }, sentences, saveRest = () => {}) {
			// The disabled button stops a second press only once the page has redrawn.
			if (this.saving) {
				return
			}
			this.forgetOutcome()
			const sent = this.form
			this.sending.push(sent)
			try {
				const stored = await admin[plural].save(id, body)
				this.putInList(plural, stored)
				await saveRest(stored)
				if (this.isOpen(sent)) {
					this.form = this.formOf(stored)
					this.isSaved = true
				}
			} catch (error) {
				const name = this[plural].find((record) => record.id === id)?.name ?? body.name
				this.tellFailure(sent, await reasonFor(error, sentences), sentences.fallback, `guardar ${sentences.record ?? `«${name}»`}`)
				if (isGone(error)) {
					await this.load()
				}
			} finally {
				this.sending = this.sending.filter((form) => form !== sent)
			}
		},
	},
}
