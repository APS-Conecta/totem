# Changelog

Notable changes to `APS-Conecta/totem` from 0.5.0 on are recorded here.

Format: [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/).
Versioning: [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.8.0] - 2026-12-30

### Added

- «Saltar» in «Atender», between «Llamar de nuevo» and «No se presentó», sets the called turno aside and frees the
  ventanilla for the next one. The turno is listed under «Saltados», with the minutes since it was skipped, at every
  ventanilla that attends its unidad, until its day ends. In Estadísticas and the CSV a turno skipped after it was
  called counts as «No se presentó» (#312).
- «Llamar» on each turno of «Saltados» in «Atender» calls it to that ventanilla when the person comes back, also from a
  ventanilla other than the one that skipped it. It is a call like any other: the pantalla announces it, its clock starts
  then, and the turno can be skipped again. It needs a free ventanilla, and the panel says so while one is held (#313).
- «Saltar» in «Atender» also works with the ventanilla free: it sets the turno under «Siguiente» aside without calling
  it. Nothing is announced, the one after it is next, and the skipped one goes to «Saltados». In Estadísticas and the CSV
  a turno skipped and never called counts as «Sin atender» (#314).

### Changed

- «Cambiar ventanilla» in «Atender» is a primary button with an icon of two arrows, like «Iniciar atención» (#311).
- «Unidades y ventanillas» opens each ventanilla on its own, from its row in the tile of its unidad: its name, the unidad
  it belongs to, the others it attends, «Guardar ventanilla» and «Eliminar ventanilla». «Pertenece a» lists every unidad,
  and a ventanilla that moves to another one leaves the first unless it is ticked in «También atiende». The form of a
  unidad holds only the unidad's own data (#315).
- The voice of the pantalla says a llamado once when another is waiting by the time it has said it, and the next one
  starts. A llamado with nobody behind it is said twice, and the chime rings before each (#317).

### Fixed

- Llamados that arrive together no longer change the card of the pantalla at once to the last of them: each has it while
  the voice says it, and at least six seconds, also with no sound. Up to three that wait are listed under «Enseguida»,
  above «Últimos llamados». A sound that stalls does not hold the llamados that wait (#316, #327).

### Removed

- The link «Abrir tótem» at the end of the staff menu, which opened the default kiosk. «Abrir» on the tile of each tótem
  opens that tótem (#310).

## [0.7.0] - 2026-12-28

### Added

- The editor of a unidad has «Pertenece a» for each ventanilla that attends more than one: it gives the ventanilla to
  another of its unidades, also while it holds a turno. The ventanilla is listed there and the voice of the pantalla
  names that unidad (#296).

### Fixed

- A deletion of a ventanilla, a pantalla or a tótem, or a test print of a tótem, that fails after its editor was closed,
  after another record was opened or after its section was left shows a notice that names the record and gives the
  reason (#295).
- On the tótem a unidad whose «Cupo diario» is used up is grey, with a lock and «Hoy no quedan turnos. Vuelve mañana»,
  and cannot be chosen until the next day. The tótem asks for the list at once after each turno taken at it, so the card
  closes with the last one (#297).
- A tótem whose address does not exist says «Este tótem no existe» and sends the patient to SOME. It said «Sin conexión»
  for ever. It works by itself once somebody creates it (#298).
- A pantalla keeps its last llamados under «Sin conexión» while the app is switched off. It said that the pantalla does
  not exist (#298).

## [0.6.0] - 2026-12-28

### Added

- On the tótem a unidad outside its hours is grey, with a lock and «Cerrada. Atiende de 08:00 a 20:00», and cannot be
  chosen. It closes and opens by itself with the list the tótem asks for once a minute; the server's clock decides
  (#235).
- The editor of a Pantalla has «Sonido desde el encendido»: the command that opens it in Chrome with sound from the
  start, with «Copiar» (#233).
- `occ totem:first-setup [<sector>...]` creates the starting set of a new centre: one unidad per sector with its
  «Ventanilla 1», «Pantalla 1» and «Tótem 1». It runs once, and only while Tótem is empty (#248).

### Changed

- `src/aps/spinner.js` and `vendor/aps/common/src/StartupScreen.php`, aps-common's shared loading piece, join the
  synced copies (#222).
- Every page of Tótem starts on Nextcloud's spinner instead of an empty page, and the kiosk and the display show it
  over the whole screen. If the page has not started after 20 seconds, a grey line under it says that it could not load
  and what to do (#223).
- The statistics wait on the same spinner, with no text on the screen, and a screen reader says what is loading (#223).
- `docs/mockups/redesign.html`, approved on 2026-12-25, is the mockup the screens follow, with its brief
  `docs/mockups/redesign-prompt.md`; AGENTS.md names it, and the two older mockups say which parts still hold (#227).
- The Pantalla starts its sound as it opens, and on any touch or key where the browser blocks it. The button «Toca aquí
  para activar el sonido» and the footer's caption about sound are gone (#232).
- A ventanilla belongs to one unidad, the first in its list, and may help the others: each unidad can have its own
  «Ventanilla 1», and a second one in the same unidad is refused. When it calls for a unidad it helps, the voice adds its
  own («Dirígete a ventanilla 1 de Sector Luna.»). A ventanilla saved before keeps its list (#234).
- The Tótem's home screen shows one white card per unidad, with its prefix on a block of its colour, its name in bold at
  the largest size that fits, how many turnos wait and until when it attends. The cards fill the screen whatever their
  number and its shape; from seven unidades on, pages of six say «Página 1 de 2». The header has the centre's name, the
  clock, «Toca la unidad a la que vienes» and the three steps (#236).
- The Tótem's question screen has the unidad's name in the header, three drawings with their words («60 años o más»,
  «Discapacidad», «Cuidas a alguien») and two answers of the same size: «Sí», Atención preferente, and «No», Atención
  general. On a wide screen the answers stand to the right of the question. The answer that was tapped shows a small
  spinner until the turno arrives (#237).
- The Tótem's last screen is a paper ticket: the unidad on its colour, the number as large as the screen allows,
  «Atención preferente» when it applies and «Retira tu ticket y espera tu llamado.», with three drawings of what to do
  next. The new button «Terminar» goes home at once and empties during the eight seconds before the screen does it (#238).
- The refusal, «Sin conexión» and the ticket that did not print are light screens with one sentence and what to do. A
  Tótem with no unidad to offer says «Aún no hay unidades» (#238).
- The Pantalla fills the screen: a header with the centre's name, the date and a large clock, and the current llamado
  in three bands, the unidad on its colour, the number, and an arrow with the ventanilla, with its own unidad when it
  helps another. The six «Últimos llamados» share the height, each with its ventanilla and unidad (#239).
- Before the first llamado of the Día the Pantalla says «Espera aquí tu llamado», with three drawings of what to do. The
  footer is gone: a lost connection shows in the header as «Sin conexión» (#239).
- «Unidades» and «Ventanillas» are one section, «Unidades y ventanillas»: each unidad is listed with its ventanillas, and
  its editor holds them, with their name, the other unidades they help («También atiende») and «Agregar ventanilla».
  «+ Ventanilla» on a unidad creates the next number at once. The address `/admin#boxes` opens this section (#240).
- «Unidades y ventanillas» shows one tile per unidad: its colour and prefix, its hours, quota and state, and its
  ventanillas. The editor shows the Tótem's own card, which follows the name, the prefix, the colour and the hours
  while they are typed, and offers eight colours that text can be read on, besides any other (#241).
- On a window wider than 1180 px, each configuration section opens its first item by itself. «Guardar» stays in view
  in the editor of a unidad and of a pantalla (#241).
- «Ventanilla» in the menu is «Atender», with the number of turnos waiting beside it. Without a remembered ventanilla it
  shows one tile per unidad: how many wait, the longest wait, its ventanillas as large buttons that say «Libre» or which
  turno they hold, and the next turnos in the order they are called (#242).
- Atender shows everything in one view: how many wait and the longest wait, what the ventanilla closed that day
  (atendidos and no se presentó), the turno on its unidad's colour with its timer or the next one with the reason, the
  whole waiting list, which is no longer in the sidebar, and the last three turnos of the ventanilla (#243).
- «Pantallas» and «Tótems» show a tile for each one, with a small live view of its real screen: the same call or the
  same unidades, with no sound and nothing to touch. The tile has its address, with «Editar», «Abrir» and «Copiar
  dirección», in place of the editor (#244).
- «Guardar tótem» stays in view in the editor of a Tótem, as in those of a unidad and of a Pantalla (#244).
- Estadísticas shows the period as charts with the same counts: a column per day for a week or a month, and a bar per
  unidad, the sectores apart, each split into atendidos, no se presentó and sin atender. The period is chosen in the title
  row, and the tables, the CSV and the split in the sidebar do not change (#245).
- The staff app uses the whole window: the tiles, the queue and the charts grow with it, and only text read as a
  paragraph keeps its line length (#246).
- On a phone the staff menu is a row above the section, always in view, in place of a button that opens it (#246).
- The name of a unidad has up to 60 characters instead of 28. The Tótem, the Pantalla and the printed ticket show it
  whole: it takes the lines it needs, and the turno's number, the ventanilla and the answers keep their size (#247).
- The name of a unidad, a ventanilla, a pantalla or a tótem is refused when it holds a line break or another control
  character (#248).

### Fixed

- The e2e suite gives each unidad a prefix no other unidad of the run holds, so two parallel workers never ask for the
  same one («Ya existe una unidad con el prefijo …») (#209).
- `e2e/responsive.spec.js` runs more than once on one instance: before it creates its unidad it takes the prefix `WWWW`
  back from whatever unidad an earlier run left («Ya existe una unidad con el prefijo WWWW.») (#215).
- Nextcloud's menu, the browser's tab, the list of apps and the staff app's navigation say «Tótem», also for an account
  in English (#218).
- The links «Abrir tótem» and «Abrir pantalla» and the mark «SIGUIENTE» can be read: they were white on white or on a
  near-white row (#229).
- In the suite, the Tótem's page and the printed ticket say the centre's short name instead of the suite's; without
  the suite, or with no short name set, they say that Nextcloud's name (#221).
- The kiosk and the display are light on a device in dark mode: white, with Nextcloud's light theme, from before the
  app draws (#228).
- The address of a Pantalla that does not exist says «Esta pantalla no existe. Revisa la dirección en Tótem, Pantallas.»
  instead of «Sin conexión con el servidor». The page keeps asking, so a Pantalla created there later shows by itself
  (#230).
- «Guardar» in Unidades, Ventanillas, Pantallas and Tótems shows a small spinner and is disabled until the answer
  arrives, so a save cannot be sent twice; «Guardado.» shows beside the button, the list takes the new values from the
  answer, and an error keeps what was typed (#231).
- The longest name of a unidad wraps in «Pantallas», «Tótems» and the lists of unidades of the editors, where it was
  only read by scrolling sideways (#244).
- The longest name of a unidad wraps in «Atender», under the ventanilla's name and under the turno, and after «También» in
  «Unidades y ventanillas», where it ran past the panel or was cut (#246).
- With Nextcloud's light theme, the staff pages look the same on a device in dark mode: the browser's own controls, such
  as the clock of an hour, are light too (#246).
- «Últimos llamados» shows the whole name of a unidad under its ventanilla, where a long one ended in «…» (#247).
- The e2e helpers that issue a turno and call it hold when the Día changes between the two: the box finds none waiting,
  so they issue another («No hay turnos en espera.») (#256).
- `e2e/tts.spec.js` passes whether or not the instance has another box, whose presence changes how the box is said
  (#258), also after a run that died before its cleanup (#220).
- A save in Unidades, Ventanillas, Pantallas and Tótems that fails after another record was opened shows a notice that
  names what was not saved and gives the reason, and leaves the open form alone (#261).
- In the editors of Configuración, what a person types while the editor is still opening stays in the field: the
  editor's title took the focus from it, and part of the name was lost (#273).
- The ticket that the browser prints shows the whole number of the turno in any font: the number takes the largest size
  that fits the paper, where the paper cut it at both edges (#280).
- «Anterior» and «Siguiente» keep their whole word on an upright Tótem, where a wide font ended them in «…» (#280).
- A save in Unidades, Ventanillas, Pantallas and Tótems that fails after its editor was closed, or after its section was
  left, shows a notice that names what was not saved and gives the reason (#289).
- The ticket that the browser prints starts at the corner of the paper and keeps every line inside what an 80 mm printer
  reaches. Nextcloud's margin moved it 2 mm to the right, where the last letters could be cut, and left 13 mm blank on
  top (#290).

## [0.5.2] - 2026-12-19

### Changed

- The aps-common copies in `vendor/aps/common/src/` follow aps-common: `RefusesOcs`, the shared 422 refusal for OCS
  controllers, comes in and nothing uses it yet, and the docblocks of `Refusal` and `Refuses` follow it (#201).

## [0.5.1] - 2026-12-19

### Added

- AGENTS.md opens with the org's shared agent rules, and CI runs the org's agent rules check pinned by commit SHA
  (#179, #181).

### Changed

- Documentation, CI and aps-common copies: the shared agent rules are rendered again at APS-Conecta/.github@1aad5d0 and
  then @f55540f (#182, #188), the voice check is pinned to APS-Conecta/.github@5e646ea (#187), the e2e job prints the
  instance's log when it fails and the e2e `world()` keeps its ids apart per worker (#193), and the aps-common copies
  follow aps-common (#190, #192, #195).

### Fixed

- The texts the app shows and says speak in «tú» (es-CL): the refusals, the Tótem, the Ventanilla, the Pantalla and its
  spoken llamado, the Configuración forms and Estadísticas; CI runs the org's voice check pinned by commit SHA (#180,
  #183).
- Estadísticas' note for a board with no sector, the mockups and ADR-0005's spike phrase speak in «tú», and CI's
  voice check reads their «usted» forms (#185, #186).
- Two overlapping creates of one servicio name: the later one is refused with «Ya existe una unidad con ese nombre.»
  instead of a server error (#193).

## [0.5.0] - 2026-12-08

### Added

- A print a Tótem's network printer does not take logs the address it tried next to the host: the IPv4 address the
  printer check approved, or null when the check refused the host (#156).
- The Tótem and the Pantalla take their colours, fonts and radii from the APS brand theme variables and Nc*
  components, the turno label fits its screen in the theme's fallback font, the app icon is a Material Design Icons
  glyph, and CI runs the org's shared style check pinned by commit SHA (#157).

### Changed

- A box finds the turno it holds through an index on `box_id` and `estado`: migration step 0.4.1 drops
  `totem_turno_box_idx` and adds `totem_turno_box_estado_idx` (#142).
- The display feed reads the Box table once per answer; a llamado whose box was deleted shows under the generic name
  Ventanilla (#143).
- One code style per language (JavaScript and Vue, PHP, shell), checked by the static gates and applied in one
  reformat; `git blame` skips the reformat commit (#166, #167).
- The aps-common copies follow aps-common's reformat (#169).
- Dependencies: `@nextcloud/vue` 9.14.0 → 9.14.1 (#90), `vue` ^3.5.0 → ^3.5.45 (#91), `doctrine/dbal` 4.5.0 → 4.6.0
  (#94, #97) and 11 npm development dependencies (#107).
- Documentation and CI: CI runs the PHP, integration, frontend and e2e suites on every pull request (#101); the
  release workflow pins the shared workflow that reads gestion-aio's `apps.pub` (#93); the threat model names every key
  of the Pantalla feed, pinned by an integration test (#139); AGENTS.md, CONTEXT.md, the README, the ADRs, the threat
  model and code comments are corrected and completed (#102, #135, #136, #137, #140, #141, #171, #172, #174, #175).
- Tests and refactors with no change in behaviour (#109, #128, #144, #145, #146, #147, #149, #150, #151, #152, #153,
  #154, #155).

### Fixed

- The daily quota re-check withdraws a turno it has just issued only while that turno is still waiting, so a box
  that called it in between keeps it (#105).
- Two «Llamar siguiente» calls racing on one box choose again after giving their claim back, instead of both refusing
  while the box holds no turno (#106).
- A «Llamar siguiente» that claims a turno while its box is being deleted gives the turno back, so no turno stays
  called on a deleted box (#110).
- A Tótem or Pantalla that shares its name with another saves a new printer, servicios, volume or voice; a rename onto
  another's name is refused (#111).
- Two overlapping creates of one Tótem or Pantalla name answer the name refusal instead of a server error (#112).
- A box create or rename to a name another box holds is refused with «Ya existe una ventanilla con ese nombre.»
  (#113).
- A Tótem, Pantalla or box name with no ASCII letter or digit, which makes no address, is refused on create and on
  rename (#114).
- The turno number on the Tótem's ticket and the Pantalla's current turno fit their box for the widest 4-letter
  prefix (#118).
- Every way back to the Tótem's home (the ticket countdown, the idle timeout, «‹ Volver», «Volver al inicio») shows
  the first page of servicios (#115).
- The Tótem drops a turno refusal that arrives after its patient has left the Preferente question, so it does not show
  on the next patient's screen (#116).
- The servicio bar ignores taps right after a return home, so a double tap on «Volver al inicio» or «‹ Volver» opens
  no question for a unidad the patient did not pick (#119).
- The Tótem's double-tap guard times the gap between two taps from the click events' own time stamps (#120).
- Sí and No ignore taps for the same 500 ms window when the «Sin conexión» notice clears off the Preferente question
  (#121).
- The Pantalla reads its sound state on every feed answer, so a sound context suspended after the page opened shows
  the unlock button instead of dropping every Aviso (#122).
- After a feed outage the Pantalla plays one Aviso, for the newest llamado, instead of one per llamado made meanwhile
  (#123).
- A Piper phrase the voice worker never answers fails after its time limit, so later Avisos still sound (#124).
- The Pantalla warms up its voice on every feed answer that names it, not only on the first one (#125).
- A Pantalla, and the admin page's «Probar aviso», keep only the Piper voice asked for last and release the previous
  one (#126).
- The browser voice fallback waits for a voice list that is still loading (#129).
- A servicio link set is replaced in one transaction, so a reader sees the old set or the new one, never an empty one
  (#132).
- A failed older synthesis of a phrase keeps the phrase's newer Piper audio (#130).
- A Piper voice load keeps running past its time limit, so a slow link still loads the voice (#133).
- A failed printer host name lookup is remembered per host for 30 seconds; while it holds, a print fails without
  asking the resolver (#134).
- Two box refusals name the «No se presentó» button (#138).
- The bundled voice's unavailable error is worded in English, like the engine's other internal errors (#148).
