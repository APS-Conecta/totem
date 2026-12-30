<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Service;

use OCA\Totem\Db\Box;
use OCA\Totem\Db\BoxMapper;
use OCA\Totem\Db\ServicioLinks;
use OCA\Totem\Db\ServicioMapper;
use OCA\Totem\Db\Turno;
use OCA\Totem\Db\TurnoMapper;
use OCA\Totem\Exception\Refused;
use OCP\AppFramework\Db\DoesNotExistException;

/** The admin's boxes: a desk, the servicio it belongs to (the first of its servicioIds) and the ones it helps. */
class BoxService {
	use ChecksNames;
	use ChecksServicios;

	private const NAME_TAKEN = 'Ya existe una ventanilla con ese nombre.';

	public function __construct(
		private BoxMapper $boxes,
		private ServicioLinks $links,
		private ServicioMapper $servicios,
		private TurnoMapper $turnos,
		private Today $today,
	) {
	}

	/** @return list<array{id: int, name: string, servicioIds: list<int>}> */
	public function list(): array {
		return array_map($this->present(...), $this->boxes->findAll());
	}

	/** @param array<string, mixed> $data */
	public function create(array $data): array {
		[$name, $servicioIds] = $this->clean($data);
		$box = new Box();
		$box->setName($name);
		$this->assertNameFree($box, $this->boxesOf($servicioIds[0], $this->links->ownByBox()), self::NAME_TAKEN);
		$box = $this->boxes->insert($box);
		$this->links->replace(ServicioLinks::BOX, (int)$box->getId(), $servicioIds);

		return $this->present($box);
	}

	/**
	 * @param array<string, mixed> $data
	 * @throws DoesNotExistException
	 */
	public function update(int $id, array $data): array {
		$box = $this->boxes->find($id);
		$storedName = $box->getName();
		[$name, $servicioIds] = $this->clean($data);
		$box->setName($name);
		$own = $this->links->ownByBox();
		$moved = ($own[$id] ?? null) !== $servicioIds[0];
		$this->assertRenameFree($storedName, $box, $this->boxesOf($servicioIds[0], $own), self::NAME_TAKEN, $moved);
		$box = $this->boxes->update($box);
		$this->links->replace(ServicioLinks::BOX, $id, $servicioIds);

		return $this->present($box);
	}

	/**
	 * @throws DoesNotExistException
	 * @throws Refused the box is attending someone right now
	 */
	public function delete(int $id): void {
		$box = $this->boxes->find($id);
		$skipped = $this->turnos->findSkipped($this->links->ids(ServicioLinks::BOX, $id), $this->today->day()); // a call empties their times
		if ($this->turnos->findActiveForBox($id) !== null) {
			throw new Refused('Esta ventanilla tiene un turno en curso.');
		}
		$this->boxes->delete($box);
		$this->links->replace(ServicioLinks::BOX, $id, []);
		// A call racing this delete may have claimed after the guard above: give its turno back as it was (CallService::call re-reads the box the same way).
		$claimed = $this->turnos->findActiveForBox($id);
		if ($claimed !== null) {
			$before = array_filter($skipped, static fn (Turno $t): bool => $t->getId() === $claimed->getId());
			$this->turnos->release((int)$claimed->getId(), $id, array_shift($before));
		}
	}

	/**
	 * @param array<int, int> $own each box's own servicio id, by box id
	 * @return list<Box> the boxes that belong to the servicio
	 */
	private function boxesOf(int $servicioId, array $own): array {
		return array_values(array_filter($this->boxes->findAll(), static fn (Box $b): bool => ($own[(int)$b->getId()] ?? null) === $servicioId));
	}

	/**
	 * @param array<string, mixed> $data
	 * @return array{string, list<int>}
	 */
	private function clean(array $data): array {
		$name = Fields::text($data['name'] ?? '', 'El nombre', 14);
		$servicioIds = Fields::ids($data['servicioIds'] ?? []);
		if ($servicioIds === []) {
			throw new Refused('Elige al menos una unidad para la ventanilla.');
		}
		$this->assertServiciosExist($servicioIds);

		return [$name, $servicioIds];
	}

	private function present(Box $box): array {
		return ['id' => (int)$box->getId(), 'name' => $box->getName(), 'servicioIds' => $this->links->ids(ServicioLinks::BOX, (int)$box->getId())];
	}
}
