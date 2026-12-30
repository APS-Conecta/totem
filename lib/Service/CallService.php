<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Service;

use OCA\Totem\Db\BoxMapper;
use OCA\Totem\Db\Llamado;
use OCA\Totem\Db\LlamadoMapper;
use OCA\Totem\Db\Servicio;
use OCA\Totem\Db\ServicioLinks;
use OCA\Totem\Db\ServicioMapper;
use OCA\Totem\Db\Turno;
use OCA\Totem\Db\TurnoMapper;
use OCA\Totem\Domain\Estado;
use OCA\Totem\Domain\NextCall;
use OCA\Totem\Domain\QueuedTurno;
use OCA\Totem\Domain\TurnoLabel;
use OCA\Totem\Exception\Refused;
use OCP\AppFramework\Db\DoesNotExistException;

/**
 * What a box does: call the next turno or a skipped one, call it again, start attending it,
 * finish it, mark it as not shown, or skip it. Every action answers with the box's
 * state, which is what the box console renders.
 */
class CallService {
	/** Another box may win the turno this one chose, or a racing call on this box may give it back; choose again this many times. */
	private const ATTEMPTS = 3;

	/** How many of a servicio's next turnos the overview lists. */
	private const NEXT_SHOWN = 5;

	/** How many of the turnos a box has closed today its state lists. */
	private const LAST_SHOWN = 3;

	private const CHANGED = 'El turno ya cambió. Actualiza la pantalla.';

	private const STILL_HOLDS = 'Finaliza la atención del turno actual o marca “No se presentó” antes de llamar otro.';

	private const NOT_SKIPPED = 'Ese turno no está en “Saltados” de esta ventanilla.';

	public function __construct(
		private BoxMapper $boxes,
		private ServicioLinks $links,
		private ServicioMapper $servicios,
		private TurnoMapper $turnos,
		private LlamadoMapper $llamados,
		private Today $today,
	) {
	}

	/**
	 * @return array<string, mixed>
	 * @throws DoesNotExistException the box is unknown
	 * @throws Refused
	 */
	public function callNext(int $boxId): array {
		return $this->call($boxId, fn (array $servicioIds): Turno => $this->pick($servicioIds)['turno'] ?? throw new Refused('No hay turnos en espera.'));
	}

	/**
	 * Call one of the turnos the box lists as skipped, because the person came back: a call like any other.
	 *
	 * @return array<string, mixed>
	 * @throws DoesNotExistException the box is unknown
	 * @throws Refused
	 */
	public function callSkipped(int $boxId, int $turnoId): array {
		return $this->call($boxId, fn (array $servicioIds): Turno => $this->skipped($turnoId, $servicioIds));
	}

	/** @param \Closure(list<int>): Turno $choose the turno to call, of the servicios the box attends */
	private function call(int $boxId, \Closure $choose): array {
		$this->boxes->find($boxId);
		$servicioIds = $this->links->ids(ServicioLinks::BOX, $boxId);
		if ($servicioIds === []) {
			throw new Refused('Esta ventanilla no tiene unidades asignadas.');
		}

		for ($attempt = 1; $attempt <= self::ATTEMPTS; $attempt++) {
			if ($this->turnos->findActiveForBox($boxId) !== null) {
				throw new Refused(self::STILL_HOLDS);
			}
			$turno = $choose($servicioIds);
			$id = (int)$turno->getId();
			if ($this->turnos->claim($id, $boxId, $this->today->now(), Estado::from($turno->getEstado()))) {
				// The claim has committed before this count (autocommit; a caller's transaction under MySQL's REPEATABLE READ would hide a racing claim).
				if ($this->turnos->countActiveForBox($boxId) > 1) {
					$this->turnos->release($id, $boxId, $turno); // false when a console already moved it on: it keeps that estado, unannounced
					continue; // refused above, or below on the last attempt, unless the racing call gave its turno back too: the box then holds nothing, so choose again
				}
				// Re-read the box after the claim, as the count above: a racing delete either sees this claim or is seen here.
				try {
					$this->boxes->find($boxId);
				} catch (DoesNotExistException $e) {
					$this->turnos->release($id, $boxId, $turno);
					throw $e;
				}
				$this->log($id, $turno->getServicioId(), $boxId);

				return $this->state($boxId);
			}
		}

		throw new Refused($this->turnos->findActiveForBox($boxId) === null ? 'Otra ventanilla tomó ese turno. Inténtalo de nuevo.' : self::STILL_HOLDS);
	}

	/** Announce the held turno again: another llamado, the turno itself unchanged. */
	public function recall(int $boxId): array {
		$turno = $this->held($boxId, Estado::Called, 'No hay un turno llamado para repetir.');
		$this->log((int)$turno->getId(), $turno->getServicioId(), $boxId);

		return $this->state($boxId);
	}

	public function start(int $boxId): array {
		return $this->move($boxId, Estado::Called, Estado::InService, 'No hay un turno llamado para iniciar.');
	}

	public function finish(int $boxId): array {
		return $this->move($boxId, Estado::InService, Estado::Completed, 'No hay un turno en atención para finalizar.');
	}

	public function absent(int $boxId): array {
		return $this->move($boxId, Estado::Called, Estado::NoShow, 'No hay un turno llamado para marcar “No se presentó”.');
	}

	/**
	 * Set aside the turno the box called, which frees the box; or, with the box free, the next one, which nobody calls.
	 * The caller names the turno, so a late press never skips another one. The box keeps a called turno of an earlier
	 * Día, which no box could call again, and one of a servicio it does not attend.
	 */
	public function skip(int $boxId, int $turnoId): array {
		$this->boxes->find($boxId);
		$servicioIds = $this->links->ids(ServicioLinks::BOX, $boxId);
		$turno = $this->turnos->findActiveForBox($boxId) ?? $this->pick($servicioIds)['turno'] ?? null;
		if ($turno?->getEstado() === Estado::InService->value) {
			throw new Refused('No hay un turno llamado para saltar.');
		}
		if ($turno?->getId() !== $turnoId) {
			throw new Refused(self::CHANGED);
		}
		if ($turno->getDay() !== $this->today->day()) {
			throw new Refused('Este turno es de un día anterior y ya no se podría volver a llamar. Usa “Iniciar atención” o “No se presentó”.');
		}
		if (!in_array($turno->getServicioId(), $servicioIds, true)) {
			throw new Refused('Esta ventanilla ya no atiende la unidad de este turno. Usa “Iniciar atención” o “No se presentó”.');
		}

		return $this->transition($boxId, $turno, Estado::from($turno->getEstado()), Estado::Skipped);
	}

	/**
	 * The box console's whole picture: who is held, who waits (oldest first),
	 * when nobody is held, who is next and why, which turnos of its servicios are
	 * skipped, and what the box closed today.
	 *
	 * @return array<string, mixed>
	 * @throws DoesNotExistException
	 */
	public function state(int $boxId): array {
		$box = $this->boxes->find($boxId);
		$servicioIds = $this->links->ids(ServicioLinks::BOX, $boxId);
		$held = $this->turnos->findActiveForBox($boxId);
		$closed = $this->turnos->findClosedByBox($boxId, $this->today->day());

		$servicios = [];
		$waiting = [];
		foreach ($servicioIds as $servicioId) {
			$servicios[$servicioId] = $this->servicios->find($servicioId);
			foreach ($this->turnos->findWaiting($servicioId, $this->today->day()) as $t) {
				$waiting[] = $t;
			}
		}
		usort($waiting, static fn (Turno $a, Turno $b) => [$a->getCreatedAt(), $a->getId()] <=> [$b->getCreatedAt(), $b->getId()]);

		$next = null;
		$why = '';
		if ($held === null) {
			$pick = $this->pick($servicioIds);
			if ($pick === null) {
				$why = 'No hay turnos en espera en las unidades de esta ventanilla.';
			} else {
				$next = $this->presentWaiting($pick['turno'], $servicios[$pick['queued']->servicioId]);
				$why = NextCall::why($pick['queued'], $pick['generalDue']) . '.';
				if ($pick['competed']) {
					$why .= ' Entre las unidades de la ventanilla, es el que más espera.';
				}
			}
		}

		return [
			'box' => [
				'id' => $boxId,
				'name' => $box->getName(),
				'servicios' => array_values(array_map(static fn (Servicio $s) => $s->getName(), $servicios)),
			],
			'current' => $held === null ? null : $this->present($held, $servicios[$held->getServicioId()] ?? null) + [
				'estado' => $held->getEstado(),
				'since' => $held->getEstado() === Estado::InService->value ? $held->getServedAt() : $held->getCalledAt(),
			],
			'waiting' => array_map(fn (Turno $t) => $this->presentWaiting($t, $servicios[$t->getServicioId()]), $waiting),
			'next' => $next,
			'why' => $why,
			'atendidos' => count(array_filter($closed, static fn (Turno $t) => $t->getEstado() === Estado::Completed->value)),
			'noShow' => count(array_filter($closed, static fn (Turno $t) => $t->getEstado() === Estado::NoShow->value)),
			'skipped' => array_map(
				fn (Turno $t) => $this->present($t, $servicios[$t->getServicioId()]) + ['skippedMinutes' => $this->minutesSince((int)$t->getFinishedAt())],
				$this->turnos->findSkipped($servicioIds, $this->today->day()),
			),
			'last' => array_map(
				fn (Turno $t) => $this->present($t, $servicios[$t->getServicioId()] ?? null) + ['estado' => $t->getEstado()],
				array_slice($closed, 0, self::LAST_SHOWN),
			),
		];
	}

	/**
	 * What the staff app shows of every queue at once: each servicio with its turnos waiting today and the next ones
	 * in the order they are called, and each box with the label of the turno it holds. A servicio switched off is
	 * listed while a box belongs to it or a turno waits in it.
	 *
	 * @param list<array{id: int, name: string, servicioIds: list<int>}> $boxes {@see BoxService::list()}
	 * @return array{servicios: list<array<string, mixed>>, boxes: list<array{id: int, name: string, servicioIds: list<int>, holds: string|null}>}
	 */
	public function overview(array $boxes): array {
		$own = array_map(static fn (array $box): ?int => $box['servicioIds'][0] ?? null, $boxes);
		$servicios = [];
		foreach ($this->servicios->findAll() as $s) {
			$waiting = $this->turnos->findWaiting((int)$s->getId(), $this->today->day());
			if ($s->getActive() || $waiting !== [] || in_array((int)$s->getId(), $own, true)) {
				$servicios[] = [
					'id' => (int)$s->getId(),
					'name' => $s->getName(),
					'color' => $s->getColor(),
					'waiting' => count($waiting),
					'longestMinutes' => $waiting === [] ? 0 : $this->minutesSince($waiting[0]->getCreatedAt()),
					'next' => array_map(fn (Turno $t) => $this->presentWaiting($t, $s), $this->nextOf((int)$s->getId(), $waiting)),
				];
			}
		}

		return [
			'servicios' => $servicios,
			'boxes' => array_map(function (array $box): array {
				$held = $this->turnos->findActiveForBox($box['id']);

				return $box + ['holds' => $held === null ? null : $this->present($held)['label']];
			}, $boxes),
		];
	}

	/**
	 * The turnos the servicio calls next, in order: NextCall's candidate each time, as if the one before had been called.
	 *
	 * @param Turno[] $waiting
	 * @return list<Turno> at most {@see self::NEXT_SHOWN}
	 */
	private function nextOf(int $servicioId, array $waiting): array {
		$entities = [];
		foreach ($waiting as $t) {
			$entities[(int)$t->getId()] = $t;
		}
		$queued = array_map($this->queued(...), $entities);
		$history = $queued === [] ? [] : $this->turnos->lastCalledPreferente($servicioId, $this->today->day(), 2);
		$next = [];
		while (count($next) < self::NEXT_SHOWN && ($candidate = NextCall::candidate(array_values($queued), $history)) !== null) {
			$next[] = $entities[$candidate->id];
			unset($queued[$candidate->id]);
			$history = array_slice([$candidate->preferente, ...$history], 0, 2);
		}

		return $next;
	}

	private function queued(Turno $t): QueuedTurno {
		return new QueuedTurno((int)$t->getId(), $t->getServicioId(), $t->getPreferente(), $t->getCreatedAt());
	}

	/**
	 * Each servicio's own candidate (the 2:1 rule), then the one that has waited longest.
	 *
	 * @param list<int> $servicioIds
	 * @return array{queued: QueuedTurno, turno: Turno, generalDue: bool, competed: bool}|null
	 */
	private function pick(array $servicioIds): ?array {
		$day = $this->today->day();
		$candidates = [];
		$entities = [];
		$due = [];
		foreach ($servicioIds as $servicioId) {
			$waiting = $this->turnos->findWaiting($servicioId, $day);
			$queued = array_map($this->queued(...), $waiting);
			$history = $this->turnos->lastCalledPreferente($servicioId, $day, 2);
			$due[$servicioId] = NextCall::generalIsDue($history);
			foreach ($waiting as $t) {
				$entities[(int)$t->getId()] = $t;
			}
			$candidate = NextCall::candidate($queued, $history);
			if ($candidate !== null) {
				$candidates[] = $candidate;
			}
		}
		$chosen = NextCall::oldest($candidates);
		if ($chosen === null) {
			return null;
		}

		return ['queued' => $chosen, 'turno' => $entities[$chosen->id], 'generalDue' => $due[$chosen->servicioId], 'competed' => count($candidates) > 1];
	}

	/**
	 * The turno, when a box that attends these servicios lists it as skipped.
	 *
	 * @param list<int> $servicioIds
	 */
	private function skipped(int $turnoId, array $servicioIds): Turno {
		try {
			$turno = $this->turnos->find($turnoId);
		} catch (DoesNotExistException) {
			throw new Refused(self::NOT_SKIPPED);
		}
		if ($turno->getEstado() === Estado::Waiting->value || $turno->getDay() !== $this->today->day() || !in_array($turno->getServicioId(), $servicioIds, true)) {
			throw new Refused(self::NOT_SKIPPED);
		}
		if ($turno->getEstado() !== Estado::Skipped->value) {
			throw new Refused('Otra ventanilla ya llamó ese turno.');
		}

		return $turno;
	}

	private function log(int $turnoId, int $servicioId, int $boxId): void {
		$llamado = new Llamado();
		$llamado->setTurnoId($turnoId);
		$llamado->setServicioId($servicioId);
		$llamado->setBoxId($boxId);
		$llamado->setCalledAt($this->today->now());
		$this->llamados->insert($llamado);
	}

	/** The turno the box holds, if it is in the estado the action needs. */
	private function held(int $boxId, Estado $needed, string $refusal): Turno {
		$this->boxes->find($boxId);
		$turno = $this->turnos->findActiveForBox($boxId);
		if ($turno === null || $turno->getEstado() !== $needed->value) {
			throw new Refused($refusal);
		}

		return $turno;
	}

	private function move(int $boxId, Estado $from, Estado $to, string $refusal): array {
		return $this->transition($boxId, $this->held($boxId, $from, $refusal), $from, $to);
	}

	/** Moves the turno from the estado the box saw it in; refused when it changed meanwhile. */
	private function transition(int $boxId, Turno $turno, Estado $from, Estado $to): array {
		if (!$this->turnos->transition((int)$turno->getId(), $from, $to, $this->today->now())) {
			throw new Refused(self::CHANGED);
		}

		return $this->state($boxId);
	}

	/** @return array{id: int, label: string, servicio: string, color: string, preferente: bool, waitedMinutes: int} */
	private function presentWaiting(Turno $t, ?Servicio $servicio = null): array {
		return $this->present($t, $servicio) + ['waitedMinutes' => $this->minutesSince($t->getCreatedAt())];
	}

	private function minutesSince(int $moment): int {
		return max(0, intdiv($this->today->now() - $moment, 60));
	}

	/**
	 * @param Servicio|null $servicio the turno's, when the caller has it already
	 * @return array{id: int, label: string, servicio: string, color: string, preferente: bool}
	 */
	private function present(Turno $t, ?Servicio $servicio = null): array {
		$servicio ??= $this->servicios->find($t->getServicioId());

		return [
			'id' => (int)$t->getId(),
			'label' => TurnoLabel::of($servicio->getPrefix(), $t->getPreferente(), $t->getSeq()),
			'servicio' => $servicio->getName(),
			'color' => $servicio->getColor(),
			'preferente' => $t->getPreferente(),
		];
	}
}
