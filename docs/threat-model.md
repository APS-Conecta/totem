# Threat model — Totem

## What is protected
Nothing about a patient: a turno is a servicio, a preferente flag, a sequence and timestamps. There is no RUN, name, phone or reason. That is the point of the design (ADR-0004) and it removes the confidentiality, retention and breach questions an identified queue would raise.

## Surfaces
| Surface | Who | Guard |
|---|---|---|
| Totem page and `POST /turnos` | anyone on the clinic network (the kiosk) | opening hours, daily quota, generous `#[AnonRateLimit]` |
| The kiosk's list of unidades, `GET /public/servicios` | anyone on the clinic network (the kiosk) | read-only, no personal data; `#[AnonRateLimit]` |
| Display page and `GET /display/{slug}/feed` | anyone (the room's screen) | read-only, no personal data; `#[AnonRateLimit]` |
| Box page and call/transition endpoints | logged-in Nextcloud users | session, CSRF token, `UserRateLimit` |
| Staff app (`/box`, `/estadisticas`, `/admin`), the console and `GET /stats`, `GET /stats/csv` | logged-in Nextcloud users | session, `UserRateLimit`; the CSV link carries no CSRF token and changes nothing |
| Configuration endpoints (unidades, ventanillas, pantallas, tótems) | logged-in Nextcloud users, **not only admins** (docs/adr/0008) | session, CSRF token, `UserRateLimit` |

## The real risk: abuse of anonymous issuing
Without an identity there is no duplicate-turno check. Someone can tap repeatedly and fill the queue with turnos nobody holds, delaying real patients. Bounds, in order: the servicio's opening hours; its daily quota; a per-IP rate limit. All kiosks share one IP, so the limit must be generous; it stops a script, not a determined person at the kiosk. Staff clear ghost turnos with "No se presentó". If this is not enough in practice, add a per-kiosk cooldown (an option, not built).

## Configuration is open to every logged-in user
By the owner's decision, any account on the instance can create and change unidades, ventanillas and pantallas: opening hours, daily quotas, which unidades exist, what a pantalla shows and says. A mistaken or malicious change can close a unidad to the kiosk or silence a pantalla. Bounds: it needs a Nextcloud login, writes need the CSRF token, the endpoints are rate limited, and a unidad is switched off, never deleted, so history survives. If the set of accounts grows beyond clinic staff, restrict these endpoints to a group (an option, not built).

## The server connects to a printer address a user typed
A totem's printer is an address and a port that any logged-in user can set (configuration is open, ADR-0008) and that an anonymous visitor makes the server connect to when taking a ticket. That could turn the app into a way to probe loopback services, the cloud metadata endpoint, hosts on the Internet or arbitrary ports. Bounds: only private IPv4 addresses (or names whose IPv4 addresses are all private) on ports 9100 to 9109 are accepted, checked when the totem is saved and again at every print (a name can be re-pointed later); at each print a name is looked up at most once and the server connects to the IPv4 address that check approved, so IPv6 answers are never used; loopback, link-local, public and IPv6 addresses are refused; connections time out in one second and writes in two; a failed name lookup is remembered per host for 30 seconds and the prints in that window fail without a lookup, so a DNS server that does not answer makes at most one print per printer host every 30 seconds wait for the resolver's timeout (a successful lookup is never reused); every failure is caught and logged and never reaches the patient. What stays open: a user on the clinic network could still point a totem at another private device on a printer port, and an anonymous caller can name any totem's address when taking a ticket and so make that kiosk's printer print (bounded by the anonymous rate limit; the cost is paper). Text printed comes from names an admin typed, so control characters are stripped before they reach the printer.

## Preferente is self-declared
It is never verified and no reason is stored, by design (Ley 20.584 / 21.168 intent; verification at a self-service totem would defeat it). Abuse shows up in the Estadísticas counts (a high preferente share), not in code.

## Other
- The kiosk's list carries, for each unidad it offers, its `id`, `name`, `prefix`, `color`, its hours (`opens`, `closes`), whether it is open at that moment (`isOpen`), how many turnos wait in it today (`waiting`) and whether it has none left today (`noneLeft`), and nothing else: not its daily quota, nor how many it gave. So anyone who can reach the kiosk learns how busy each unidad is; the number names nobody (ADR-0004).
- The display feed carries `pantalla` (its `name`, `volume` and `voice`), the `day`, the `llamados` (each with its `id`, `label`, `spoken`, `servicio`, `color`, `preferente`, `box`, `boxServicio` (the name of the ventanilla's own unidad when it calls for one it helps, else null) and `calledAt`) and the `cursor`, and nothing else; none of them is patient data.
- The console's overview (`GET /console/boxes`) carries the `servicios` (each with its `id`, `name`, `color`, how many turnos wait in it today (`waiting`), the `longestMinutes` one of them has waited, and the `next` five: `id`, `label`, `servicio`, `color`, `preferente` and `waitedMinutes`) and the `boxes` (each with its `id`, `name`, `servicioIds` and the label of the turno it `holds`, else null), and nothing else; a label is a turno's number and names nobody (ADR-0004).
- A ventanilla's state (`GET /console/{boxId}/state`, and the answer of each of its actions) carries the `box` (its `id`, `name` and `servicios`, by name), the `current` turno it holds (its `estado` and `since` when), the turnos `waiting` for it and the `next` one (each with its `waitedMinutes`), `why` that one is next, today's `skipped` turnos of the unidades it attends (each with its `skippedMinutes`), how many turnos it closed that day (`atendidos` and `noShow`) and the `last` three of them (each with its `estado`); each turno is its `id`, `label`, `servicio`, `color` and `preferente`. It carries nothing else, and no name of a person (ADR-0004).
- `POST /console/{boxId}/skip` sets aside the turno that its body names (`turnoId`), with the guards of the other actions of the console. It moves only the turno that ventanilla has called or, while it holds none, the one that is next for it: another ventanilla's, one that waits and is not the next, one in attention, one of an earlier Día and one of a unidad the ventanilla does not attend are refused and stay as they were. A skipped turno stays listed at every ventanilla of its unidad that day.
- The statistics answer carries servicio names, colors and whole-number counts only (ADR-0007); a CSV cell that could run as a spreadsheet formula is defused.
- The bundled voice model runs in the browser; no text leaves the machine.
- `totem_llamado` is append-only: the display feed and the audit trail.
