# Changelog

Notable changes to `APS-Conecta/totem` from 0.5.0 on are recorded here.

Format: [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/).
Versioning: [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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
