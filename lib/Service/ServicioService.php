<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Service;

use APS\Common\Text;
use OCA\Totem\Db\Servicio;
use OCA\Totem\Db\ServicioMapper;
use OCA\Totem\Db\TurnoMapper;
use OCA\Totem\Exception\Refused;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\DB\Exception as DbException;

/** The admin's servicios: validated, unique by name and by prefix. */
class ServicioService {
	private const NAME_TAKEN = 'Ya existe una unidad con ese nombre.';

	public function __construct(
		private ServicioMapper $servicios,
		private TurnoMapper $turnos,
	) {
	}

	/** @return list<array<string, mixed>> */
	public function list(): array {
		return array_map($this->present(...), $this->servicios->findAll());
	}

	/**
	 * What the totem shows a patient: the active servicios, and only what a card needs. A totem that
	 * lists unidades offers just those (`$onlyIds`); none listed means all.
	 *
	 * `noneLeft` says that the Día's quota is used up, by the count {@see TurnoService::issue()} refuses with, and never
	 * what the quota is: the list is public.
	 *
	 * @param string $day the Día whose turnos `waiting` and `noneLeft` count ({@see Today::day()})
	 * @param string $time HH:MM on the server's clock ({@see Today::time()}), which decides `isOpen`
	 * @param list<int> $onlyIds
	 * @return list<array{id: int, name: string, prefix: string, color: string, opens: string, closes: string, isOpen: bool, waiting: int, noneLeft: bool}>
	 */
	public function forTotem(string $day, string $time, array $onlyIds = []): array {
		$waiting = $this->turnos->waitingByServicio($day);
		$issued = $this->turnos->issuedByServicio($day);
		$offered = [];
		foreach ($this->servicios->findAll() as $s) {
			if ($s->getActive() && ($onlyIds === [] || in_array((int)$s->getId(), $onlyIds, true))) {
				$offered[] = [
					'id' => (int)$s->getId(),
					'name' => $s->getName(),
					'prefix' => $s->getPrefix(),
					'color' => $s->getColor(),
					'opens' => $s->getOpens(),
					'closes' => $s->getCloses(),
					'isOpen' => $s->isOpenAt($time),
					'waiting' => $waiting[(int)$s->getId()] ?? 0,
					'noneLeft' => $s->getDailyQuota() !== null && ($issued[(int)$s->getId()] ?? 0) >= $s->getDailyQuota(),
				];
			}
		}

		return $offered;
	}

	/** @param array<string, mixed> $data */
	public function create(array $data): array {
		$servicio = new Servicio();
		$this->fill($servicio, $data);

		return $this->present($this->insertNamed($servicio));
	}

	/**
	 * @param array<string, mixed> $data
	 * @throws DoesNotExistException
	 */
	public function update(int $id, array $data): array {
		$servicio = $this->servicios->find($id);
		$this->fill($servicio, $data);

		return $this->present($this->servicios->update($servicio));
	}

	/** @param array<string, mixed> $data */
	private function fill(Servicio $servicio, array $data): void {
		$name = Fields::text($data['name'] ?? '', 'El nombre', 60);
		$prefix = Fields::prefix($data['prefix'] ?? '');
		$opens = Fields::time($data['opens'] ?? '', 'La hora de apertura');
		$closes = Fields::time($data['closes'] ?? '', 'La hora de cierre');
		if ($opens >= $closes) {
			throw new Refused('La hora de apertura debe ser anterior a la de cierre.');
		}
		$slug = Text::slugFor($name);
		$this->assertUnique($servicio, $slug, $prefix);

		$servicio->setSlug($slug);
		$servicio->setName($name);
		$servicio->setPrefix($prefix);
		$servicio->setColor(Fields::color($data['color'] ?? ''));
		$servicio->setOpens($opens);
		$servicio->setCloses($closes);
		$servicio->setDailyQuota(Fields::quota($data['dailyQuota'] ?? null));
		$servicio->setActive(($data['active'] ?? true) === true || ($data['active'] ?? null) === 1);
		$servicio->setIsSector(($data['isSector'] ?? false) === true);
	}

	/**
	 * The create's insert: a name another create took since the read is the name's refusal, not a 500. No retry:
	 * saving again re-runs the name check. Any other database error propagates unchanged.
	 *
	 * @throws Refused when the unique slug index refuses the insert
	 */
	private function insertNamed(Servicio $servicio): Servicio {
		try {
			return $this->servicios->insert($servicio);
		} catch (DbException $e) {
			if ($e->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) {
				throw $e;
			}
			throw new Refused(self::NAME_TAKEN);
		}
	}

	/** Another servicio (not this one) must not already have the name or the prefix. */
	private function assertUnique(Servicio $servicio, string $slug, string $prefix): void {
		try {
			$same = $this->servicios->findBySlug($slug);
			if ($same->getId() !== $servicio->getId()) {
				throw new Refused(self::NAME_TAKEN);
			}
		} catch (DoesNotExistException) {
			// free
		}
		foreach ($this->servicios->findAll() as $other) {
			if ($other->getPrefix() === $prefix && $other->getId() !== $servicio->getId()) {
				throw new Refused("Ya existe una unidad con el prefijo $prefix.");
			}
		}
	}

	/** @return array{id: int, name: string, prefix: string, color: string, opens: string, closes: string, dailyQuota: int|null, active: bool, isSector: bool} */
	private function present(Servicio $s): array {
		return [
			'id' => (int)$s->getId(),
			'name' => $s->getName(),
			'prefix' => $s->getPrefix(),
			'color' => $s->getColor(),
			'opens' => $s->getOpens(),
			'closes' => $s->getCloses(),
			'dailyQuota' => $s->getDailyQuota(),
			'active' => $s->getActive(),
			'isSector' => $s->getIsSector(),
		];
	}
}
