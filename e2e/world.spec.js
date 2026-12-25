// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The app refuses a unidad whose prefix another one holds, and a finished world leaves its unidad stored. So no two
// workers of a run may ask for the same prefix, whatever their pids are (#209).

const { execFileSync } = require('node:child_process')
const { test, expect } = require('@playwright/test')

const SAME_DIGIT_PIDS = [71, 107] // 1Z and 2Z in base 36

// A worker of its own: helpers.js loaded with the pid and the clock it is given, and a page that only notes each prefix.
const WORKER = `
	const [helpers, pid, now, each] = process.argv.slice(1)
	Object.defineProperty(process, 'pid', { value: Number(pid) })
	Date.now = () => Number(now)
	const { nextPrefix, world } = require(helpers)
	const asked = []
	const page = { evaluate: async (run, [method, url, body]) => {
		if (url.endsWith('/servicios')) {
			asked.push(body.prefix)
		}
		return { id: 1 }
	} }
	const turn = { world: () => world(page), nextPrefix: () => asked.push(nextPrefix()) }
	;(async () => {
		for (let n = 0; n < 40; n++) {
			for (const name of each.split(',')) {
				await turn[name]()
			}
		}
		console.log(JSON.stringify(asked))
	})()
`

/** Every prefix two workers of one run ask for: both start at `now`, their pids end in the same digit. */
function askedByTwoWorkers(now, each) {
	return SAME_DIGIT_PIDS.flatMap((pid, index) => JSON.parse(execFileSync(
		process.execPath,
		['-e', WORKER, require.resolve('./helpers'), pid, now, each],
		{ env: { ...process.env, TEST_WORKER_INDEX: String(index) }, encoding: 'utf8' },
	)))
}

const repeated = (prefixes) => prefixes.filter((prefix, at) => prefixes.indexOf(prefix) !== at)

test('the worlds of two workers whose pids end in the same digit never share a prefix', () => {
	expect(repeated(askedByTwoWorkers(Date.now(), 'world'))).toEqual([])
})
