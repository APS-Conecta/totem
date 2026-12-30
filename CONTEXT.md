# Totem — glossary

Cross-repo ADR citations are `repo#ADR-NNNN` (`territorio#ADR-0016`); in-repo citations stay bare.

The domain's words, fixed so the code says what the team says. **On screen two of them read differently, because clinics name things differently: a Servicio is a _Unidad_ of the CESFAM (a farmacia is a unidad inside it, a vacunatorio too) and a Box is a _Ventanilla_.** Code, tables, routes and controller actions keep Servicio and Box; a name the admin types ("Box 3", "Ventanilla 2") is data. The terms are Spanish because the screens and the people who read them say them in Spanish; the code around them is English. _Avoid_ marks a term that must not appear.

**Servicio** (on screen: **Unidad**): a unit of the CESFAM with a queue a patient joins (Farmacia, Toma de Muestras, Vacunatorio, a sector…). Configured per instance: the first set-up creates one per sector, and the admin the rest. It has a name, a prefix of one to four letters or digits, a color, opening hours and an optional daily quota. _Avoid_: cola, fila, módulo, and "servicio" on screen.

**Turno**: one place in a servicio's queue for one day, written `FAR-P-014`: prefix, `P` or `G`, a sequence. It carries no patient identity. _Avoid_: ticket (that is the paper), número, atención. One exception, the owner's wording: the statistics board and its CSV say "ticket" ("Tickets emitidos"); code, routes and every other screen keep Turno.

**Preferente**: the attention a patient asks for by answering SÍ to a single self-declared question (60 or more years old, a disability, or caring for a person with one; Ley 20.584 and Ley 21.168). It is never verified and no reason is stored. The other answer is **general**. _Avoid_: prioritario, urgente.

**Llamado**: one call of a turno to a box. A re-llamado is another llamado of the same turno: the display feed is append-only, and the recent list shows a turno once. _Avoid_: aviso (that is the sound).

**Tótem**: a kiosk where a patient takes a turno, with its own public address (`/apps/totem/totem/<slug>`; the plain `/apps/totem/totem` is the default kiosk). It lists the unidades it offers (none listed means all) and may have a network ticket printer: with one the server prints the ticket there, without one the kiosk's browser prints. _Avoid_: kiosko, terminal.

**Pantalla**: a waiting-room display. It lists the servicios it shows (none listed means all) and has its own volume and voice (Mujer, Hombre or none). _Avoid_: monitor, TV.

**Box** (on screen: **Ventanilla**): a desk that belongs to one servicio, the first of its `servicioIds`, and may help others, the rest of them. Its name is unique among the boxes of its own servicio, so each sector can have its «Ventanilla 1». It calls the candidate that has waited longest among all its servicios. When that turno is of a servicio it helps, the spoken call adds the box's own («Dirígete a ventanilla 1 de Sector Luna.»). _Avoid_: "box" on screen, módulo, puesto.

**Estado**: `waiting → called → in_service → completed`, or `called → no_show`, or `waiting | called → skipped`, and `skipped → called`. _Avoid_: status.

**Saltado** (estado `skipped`): a turno that staff set aside with «Saltar»: the one the box called, because the patient did not come, which frees the box; or, with the box free, the next one, with no call and nothing announced. Every box that attends its servicio lists it under «Saltados» for the rest of its Día, with the minutes since it was skipped, and while free can call it with «Llamar», a call like any other; after it the turno can be skipped again. It waits in no queue and in no count of who waits, and still counts for the daily quota. Once called, its last call counts in the order of calls, and in Estadísticas it counts as no se presentó; never called, it does not count in the order and in Estadísticas it counts as sin atender. _Avoid_: pospuesto, pausado.

**No se presentó**: the called patient did not come, and staff closed the turno. There is no editing of a turno: a wrong servicio or preferente means a new turno.

**Día**: every turno, quota and sequence is scoped to a calendar day in the instance's time zone; no job runs and no turno changes estado when a Día ends. A turno still waiting when its Día ends is never called again and counts as sin atender on that Día; a skipped one is listed on no later Día. A box keeps the turno it holds, whatever its Día, until it is completed or marked No se presentó; it can be skipped only within its own Día, since no box could call it again after that.

**Sector**: a servicio (unidad) flagged "Es un sector", by the admin or by the first set-up (a clinic's division, such as Sector Azul). The patient is never asked for one; the statistics board counts sectors in a block apart from the other servicios. _Avoid_: zona, equipo.

**First set-up** (`occ totem:first-setup`): creates the starting set of a new centre: one servicio per sector name it is given, open 08:00 to 20:00, each with its box «Ventanilla 1»; and «Pantalla 1» and «Tótem 1», which list no servicio, so they take them all. It runs once, and only while Totem holds no servicio, box, pantalla or tótem, so nothing a person renamed or deleted comes back.

**Estadísticas**: the staff page of absolute counts of turnos for a day, a week (Monday to Sunday) or a month, by sector or servicio and by preferente or general, with how each ended (atendidos, no se presentó, sin atender). It counts turnos, never people (`docs/adr/0007`). _Avoid_: analítica, reporte.

**Aviso**: how a llamado is announced: two ding-dong chimes, then the voice, plus a pulsing frame on the display. The voice says a llamado twice, and once when another one waits by the end of the first time.
