<!-- aps-agent-rules: start 683480799c1ec8bc422e3ac1b5788e418bba62ff; generated, edit in APS-Conecta/.github -->
<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# AGENTS.md: APS-Conecta/totem

These shared rules are written once in APS-Conecta/.github. The rules of this repo alone sit under "This repo", below the block.

- Language: code, identifiers, comments, tests, commits, PRs and issues are English. Text a person reads is Spanish (es-CL) in «tú». Domain terms keep the spelling `CONTEXT.md` gives them.
- Names: a shipped table, column, route, operation id or API field is never renamed; anything else is renamed only in code the change already touches.
- Change: the smallest change that fixes the root cause. DRY, KISS, YAGNI, SOLID.
- Gate: before a PR, run what CI runs (the "This repo" section lists the commands). A step not run is named in the PR, never reported as passed. Never weaken a gate; fix the input.
- Never hand-edit lockfiles, generated files, or dependency lists outside a ticket that names the dependency.
- One ticket per PR, holding every change its description claims; under 50 lines of hand-written source (generated output and upstream syncs excluded).
- Commits and PR titles: English Conventional Commits; trailer `Assisted-by: <agent>:<model>`; author = the identity of `main`'s commits; no `Signed-off-by`; never force-push `main`.
- New files carry SPDX headers (`2026 APS Conecta`, `AGPL-3.0-or-later`).
- Secrets never appear on a command line or in a log.
- Security work starts with the repo's threat model when it has one.
- Cross-repo citations: `APS-Conecta/<repo>#N` and `<repo>#ADR-NNNN`.
- Agent skills: issues on GitHub (`APS-Conecta/totem`) through `gh`, see `docs/agents/issue-tracker.md`; canonical triage labels, see `docs/agents/triage-labels.md`; `CONTEXT.md` plus `docs/adr/`, see `docs/agents/domain.md`.
- `docs/agents/` and `.github/workflows/aps-agent-rules.yml` are rendered with this block from APS-Conecta/.github: edit them there.
<!-- aps-agent-rules: end -->

## This repo

# AGENTS.md — Totem

Turnos de atención para CESFAM, CECOSF y SAPU, a Nextcloud app: the patient takes a turno on a touch totem (two taps), staff call it from a box, the waiting-room display shows and announces it. No patient data of any kind is collected.

## Working rules

- **Standards:** the org's code rules are the docs site's [«Estándares de código»](https://aps-conecta.github.io/documentation/desarrollo/estandares-de-codigo.html) page.
- **Seams:** server behaviour is tested in the integration suite (`tests/integration/`, `make test-integration`) against the throwaway instance's real PostgreSQL; UI behaviour in the Playwright e2e suite (`e2e/`, `make e2e`) against the instance. A PR names the seam its test lives at; a test at any other seam is a review finding.
- **TDD, no exceptions:** no production code without a failing test first. Watch each test fail for the right reason, write the minimum, run the whole suite.
- **Names:** code is English, but a domain term keeps the spelling `CONTEXT.md` gives it (`Servicio`, `Turno`, `Llamado`, `Pantalla`, `Box`, `Estado`). Rename an existing name only inside code a change already touches, and never a table, column, route or controller action. **On screen a Servicio is a _Unidad_ and a Box is a _Ventanilla_** (feminine: "Nueva unidad", "Esta ventanilla"); the code keeps Servicio and Box.
- **Threat model:** read `docs/threat-model.md` before any security work.
- **Code style:** one style per language, the standard tool used as shipped (rule 13 of «Estándares de código»): JS and Vue with Nextcloud's ESLint config (`eslint.config.mjs`), PHP with Nextcloud's coding standard through php-cs-fixer (`.php-cs-fixer.dist.php`), the shell hook with shellcheck. The Makefile's target `style` checks them and `test` runs it first; its target `format` fixes what the tools can. They skip vendored code and aps-common's copies. `.git-blame-ignore-revs` lists each commit that is only the formatter's output.
- **Gate before opening a PR:** `git clone --depth 1 https://github.com/APS-Conecta/aps-common.git ../aps-common` if it is missing; `make aps-drift`; `npm ci`; `npm run lint-js`; the org's shared style check at the commit the `style` job of `.github/workflows/ci.yml` pins; `npm test`; `npm run build`, then assert the entry bundles `js/totem-totem.js`, `js/totem-display.js` and `js/totem-staff.js` (the `pages` of `webpack.config.js`) and their `.LICENSE.txt` files exist (never committed — the release packs them; a chunk webpack splits off, such as the voice worker, need not have one); `make test`; `make instance-up && make test-integration && make e2e`, then `make instance-clean`. CI (`.github/workflows/ci.yml`) runs the same suites on every pull request, one job each. A step you could not run is named in the PR, never reported as passed.
- **`src/` changed → `npm run build`**: `js/` is build output, ignored — nothing to commit. The release workflow builds the bundles before packing, and a PR fails whose build produces no bundle. Never commit `*.js.map` or `node_modules/`.
- **Never edit** `package-lock.json`, `composer.lock`, the dependency lists in `package.json`/`composer.json`, `js/tts/` by hand, or the aps-common copies `src/aps/`, `vendor/aps/common/src/`, `tests/stubs/OC/Hooks/Emitter.php` (`make aps-sync` rewrites them).
- **Strings:** what a person reads (screens, the sentences a refusal carries) is Spanish, written as literals; this app uses no `t()` / `$l->t()`. Code, comments, commits and PR text are English.
- **Every page uses Nextcloud's tokens and components only:** no pixel font sizes, no literal colours and no plain `<button>` in any of the app's styles and templates, kiosk and display included (the `style` job of `.github/workflows/ci.yml`, the org's shared style check, enforces it). Two colours are not the theme's: a unidad's colour is data, bound from a script, and the paper ticket prints black on white for the thermal roll (each the `var()` fallback of a variable nothing sets, in `src/totem/TotemView.vue`'s print styles). The staff sheet's own rules are in `src/staff/design.test.js`. Staff pages space in multiples of `--default-grid-baseline`. A new staff section is one line in `src/staff/sections.js` plus a component that renders `NcAppContent` and, if it has detail, `NcAppSidebar`.
- **Screens adapt:** the totem and the display size everything from one fitted unit and switch layout by aspect ratio; never write a fixed-pixel layout for them. The approved mockups are `docs/mockups/index.html` (totem, display, box, admin) and `docs/mockups/staff.html` (the staff app); they set the layout, and the colours and fonts are the theme's.
- **Voice assets:** `js/tts/` is committed (about 160 MB: the runtime and the two Piper models), so a release tarball is self-contained — it is the one `js/` subtree that ships as tracked bytes, beside the bundles the release builds (`docs/adr/0005`). Only `make tts-assets` (needs `npm ci`) changes it, and it verifies pinned sha256 values; never edit it by hand. `docs/mockups/voz/*.wav` are the two recordings the mockup plays.
- **One concern per PR**, with every change its description claims.

## Agent skills

### Issue tracker

GitHub Issues on `APS-Conecta/totem`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical vocabulary, unmodified: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`,
`wontfix`. All five exist on the repo. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: [`CONTEXT.md`](CONTEXT.md) for the vocabulary, [`docs/adr/`](docs/adr/) for the
decisions. See `docs/agents/domain.md`.
