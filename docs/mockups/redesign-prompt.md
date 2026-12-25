<!-- SPDX-FileCopyrightText: 2026 APS Conecta -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Prompt: redesign of Tótem's screens and first set-up

You are a senior product engineer on `APS-Conecta/totem`, a Nextcloud 34 app (PHP 8.2+, Vue 3, `@nextcloud/vue`). Redesign the kiosk, the waiting-room display and the staff app, and give a new centre a working set-up at install. The mock-up beside this file, `redesign.html`, is the visual reference: match it.

Read first: `CONTEXT.md` (the glossary), ADR-0002, 0003, 0004, 0006, 0008 and 0009, `docs/threat-model.md`, `AGENTS.md`.

## Rules that do not change

1. **Light only.** Every screen is dark ink on a white or near-white surface, whatever the device's own setting. No black or near-black background anywhere, and no `prefers-color-scheme: dark` rule.
2. **Any centre.** No sector, unidad or centre name in the code. The names come from the installer or from staff.
3. **No patient data.** A turno is a number, a unidad and a time (ADR-0004).
4. **Spanish on screen, in «tú»; English in code.** On screen a Servicio is a *Unidad* and a Box is a *Ventanilla*. The word is «Tótem», with its accent.
5. **Brand through Nextcloud's variables.** No literal colour and no pixel font size in a style; a unidad's colour is data. Headings in Fraunces, everything else in Nunito Sans, both from the theme.
6. **Fluid screens.** The kiosk and the display keep the `--k` unit and switch layout on aspect ratio (ADR-0006).
7. Public addresses, routes, tables and the printing path stay as they are. A tótem without a network printer keeps printing from its browser.

## Faults to fix

| # | Fault | Where | Done when |
|---|---|---|---|
| F1 | A device in dark mode shows the kiosk and the display black with near-black letters. Their `RENDER_AS_BASE` layout does not write the enforced theme on `<body>`, so Nextcloud's dark media query wins. | `PageController::totem`, `display` | Both pages are light from first paint in a browser set to dark, with the brand's ink. Render through a layout that writes the enforced theme, with its chrome hidden. |
| F2 | «Abrir tótem», «Abrir pantalla» and «SIGUIENTE» cannot be seen: they take `--color-primary-element-text`, which is white. | `staff.css` `.totem-link`, `WaitingList.vue` | They take the primary colour and reach 4.5:1. |
| F3 | One unidad stretches over the whole kiosk, and `NcButton`'s inner text loses the bold. | `TotemView.vue` | The layout follows the number of unidades and names are bold. See «Tótem». |
| F4 | The kiosk's footer shows the suite's product name, not the centre's. | `PageController::totem` | The centre's short name is shown. |
| F5 | The display asks for a tap to turn its sound on, and says «Sonido y voz activados» meanwhile. | `DisplayView.vue` | Neither the button nor the caption exists. See «Sound». |
| F6 | A pantalla address that does not exist says «Sin conexión con el servidor». | `DisplayView.vue`, `poll.js` | A 404 says «Esta pantalla no existe. Revisa la dirección en Tótem, Pantallas.» |
| F7 | «Guardar» gives no sign that it is working and accepts a second press. | the four configuration forms | See «Saving». |
| F8 | A patient learns that a unidad is closed only after choosing it and answering the question. | `ServicioService::forTotem`, `TotemView.vue` | The card shows its hours and cannot be chosen while closed. |
| F9 | The menu and the browser tab say «Totem». | `appinfo/info.xml` (#218) | They say «Tótem»; the app id does not change. |

## First set-up

The installer already asks for the centre's sectores on «Equipos» and turns each into its full name («Sol» becomes «Sector Sol»). When Tótem is ticked, create:

- **One unidad per sector**, with that full name, marked «Es un sector», active, 08:00 to 20:00, no daily quota.
- **«Ventanilla 1» in each of those unidades.** Staff add more later.
- **«Pantalla 1»**, showing every unidad, volume 100, woman's voice.
- **«Tótem 1»**, offering every unidad, no network printer.

Rules:

- Tótem owns this: one `occ` command that takes the sector names. The Provisionador calls it in a step of its own, as `steps/estadistica.py` does for its app.
- It runs only while Tótem holds no unidad, ventanilla, pantalla or tótem, and records that it ran. Nothing a person renamed or deleted ever comes back.
- With no sector declared it still creates «Pantalla 1» and «Tótem 1».
- **Prefix**: the first three letters of the name without «Sector», without accents («Sol» → `SOL`). When taken, keep the first two and try the later letters, then a digit. A numbered sector is `S1`, `S2`.
- **Colour**: a sector named after a colour takes it (Verde, Azul, Rojo, Amarillo…). The rest take the next one of a fixed list. Every colour carries white or ink text at 4.5:1 or better.
- **Length**: the installer accepts names up to 60 characters and a unidad 28. Raise the unidad's limit to 60. Each screen takes the largest size at which the name fits its card in one, two or more lines, so no name is cut.

## Ventanillas belong to a unidad

- A ventanilla has one unidad and may also help others, so it calls their turnos too.
- Its name is unique inside its unidad, not in the centre: every sector has its «Ventanilla 1».
- The console's picker and every list group or label ventanillas by unidad.
- The spoken call already names the unidad first («Sector Sol, general 15. Dirígete a ventanilla 1.»). Only when a ventanilla calls for a unidad it helps does the place add its own: «Dirígete a ventanilla 1 de Sector Luna.»

## Layout rules for every screen

- **Use the whole screen.** Content is sized to the space it has, so no half of a screen is left empty and nothing floats in a corner. The 1100 px limit of the staff pane goes.
- **One main thing per screen**, the largest, and one primary action.
- **Colour has two jobs.** Violet is the app: header, primary action, selection. A unidad's colour is that unidad: its block on the kiosk, its band on the display and its tile in the staff app.
- **Text on a unidad's colour** is white or ink, whichever reads better (`readableOn`). Everything a patient must read (names, numbers, ventanillas) is ink on white or on a pale tint.
- Icons come from Material Design Icons, always with their word.

## Screens

### Tótem (1080×1920, 1920×1080, tablet 1280×800 and 800×1280)

- **Header**, violet: the centre's name, the clock, the title, and three steps («Elige tu unidad», «Responde», «Retira tu ticket») lit up to the current one.
- **Home.** «Toca la unidad a la que vienes». One white card per unidad: the prefix on a block of its colour, the name in bold ink, «3 en espera» and «Hasta las 20:00». The cards share all the space left:
  - upright: one column; a single unidad gets one tall card with its block on top;
  - across: one, two or three unidades in one row, with the block on top for two and three; four in two rows of two; five and six in two rows.
  - Six to a page, then «Anterior» and «Siguiente» with «Página 1 de 2».
- **Waiting count.** The public list of unidades gains one number per unidad: how many turnos wait today. It names nobody (ADR-0004); add it to `docs/threat-model.md`.
- **Closed unidad.** Grey card with a lock: «Cerrada. Atiende de 08:00 a 20:00». Not tappable.
- **Question.** The unidad in the header with «Volver». The question as it is today, three drawings (60 años o más, discapacidad, cuidas a alguien), and «Sí» and «No» at the same size with what each means: «Atención preferente», «Atención general». Across, the question is on the left and the answers on the right.
- **Turno.** A paper ticket on a violet tint: the unidad on its colour, the number as large as the width allows, «Atención preferente» when it applies, «Retira tu ticket y espera tu llamado.» Beside it, what to do next. «Terminar» empties as the return home comes near.
- **Refusal, no connection, not printed.** One sentence, one action, same surface.
- Keep the double-tap guard, the idle return and the poll.

### Pantalla (1920×1080 and 1080×1920)

- **Header**, violet: the centre's name, the date and a large clock. A lost connection shows here as «Sin conexión», and nowhere else; the last calls stay on screen.
- **Current call**, three bands that fill the height: the unidad on its colour, the number, and an arrow with the ventanilla on a pale tint of that colour. The number and the ventanilla read from ten metres.
- **Últimos llamados.** Six rows that share the height: number, ventanilla and unidad.
- **New call.** A frame in the unidad's colour pulses for six seconds (still under reduced motion).
- **Before the first call.** «Espera aquí tu llamado» over the whole screen, with three drawings of what to do. No empty list.
- No footer.

### Sound

- The display sounds from the moment it opens. There is no button, no message and no caption about sound. People turn it down or mute it on the television itself.
- A browser blocks sound on a page nobody has touched, and a page cannot lift that by itself. So the set-up does it: «Pantallas» shows, for each one, the shortcut that opens Chrome in kiosk mode with `--autoplay-policy=no-user-gesture-required`, ready to copy, and the manual explains it. Tried in Chrome 156: without the option the page's sound stays suspended until a touch; with it, it runs from the start. A television's own browser takes no options, so the manual asks for a computer or a mini PC with Chrome.
- The page still tries to start its sound when it opens and on any touch or key, without saying so.
- `e2e/display-sound.spec.js`: with that shortcut the first call sounds with no touch; without it, the first touch anywhere is enough.

### Staff app

- **Menu.** *Operación*: Atender, with the number waiting, and Estadísticas. *Configuración*: Unidades y ventanillas, Pantallas, Tótems. «Ventanilla» and «Ventanillas» no longer sit in the same menu with one letter between them.
- **Atender, choosing.** One tile per unidad: how many wait, the longest wait, its ventanillas as large buttons that say «Libre» or which turno they hold, and the next turnos.
- **Atender, working.** Left: four figures (en espera, espera más larga, atendidos hoy, no se presentó), the turno in its unidad's colour filling the height with its timer, or, when none is held, the next one with the reason the app already gives (`NextCall::why`), the one large action, then «Llamar de nuevo» and «No se presentó». The order of calls does not change (`NextCall`: two preferentes for every general). Right: the whole waiting list and the last turnos of this ventanilla.
- **Estadísticas.** The same counts as today (ADR-0007). Period and CSV in the title row, six figures, a column per day for a week or a month, a bar per unidad split into atendidos, no se presentó and sin atender, sectores apart, and the table.
- **Unidades y ventanillas.** One tile per unidad: colour, prefix, hours, quota, state and its ventanillas. «+ Ventanilla» creates the next number at once. The editor shows the kiosk's card live, eight tested colours and any other, and for each ventanilla its name and «También atiende».
- **Pantallas and Tótems.** Each one with a live, small view of what it shows, made with the same component as the real page, and «Editar», «Abrir» and «Copiar dirección».
- **Editor.** The panel on the right, with «Guardar» always in view. On a window wider than 1180 px the first item of the section opens by itself, so the space is used and one click is saved.
- **Phone.** The menu becomes a row, and the panels stack.

### Saving

- On press the button is disabled, keeps its label and shows the small spinner every APS app shares (APS-Conecta/.github#117), within 100 ms.
- The answer updates the row in place; the list is not read again.
- «Guardado.» appears beside the button. An error keeps what was typed.
- A second press while saving sends nothing.

## Checks

- Every fault above has a test that fails before its fix.
- `e2e/responsive.spec.js` covers the four kiosk sizes and two display sizes, with one, three and nine unidades, and a 60-character name: nothing leaves the screen or overlaps.
- A browser set to dark gives the same colours as one set to light on every page.
- Text reaches 4.5:1 (3:1 at 24 px bold and over); touch targets on the kiosk are at least 96 design pixels.
- The first set-up run twice, or after a person deleted «Ventanilla 1», changes nothing.
- `CONTEXT.md` (Servicio is «never seeded» today), ADR-0006 and ADR-0008 say what the app now does.

## Out of scope

Who may configure (ADR-0008), patient identification, server push (ADR-0002), a QR code for the turno.
