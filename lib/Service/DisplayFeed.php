<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Service;

use OCA\Totem\Db\BoxMapper;
use OCA\Totem\Db\LlamadoMapper;
use OCA\Totem\Db\PantallaMapper;
use OCA\Totem\Db\ServicioLinks;
use OCA\Totem\Db\ServicioMapper;
use OCA\Totem\Db\TurnoMapper;
use OCA\Totem\Domain\SpokenPlace;
use OCA\Totem\Domain\TurnoLabel;
use OCP\AppFramework\Db\DoesNotExistException;

/**
 * What a waiting-room display asks every two seconds: the llamados after the
 * last one it saw, for the servicios it shows, and the Día they belong to.
 * Public and read-only, so it carries no patient data; docs/threat-model.md
 * names every field it sends.
 */
class DisplayFeed {
	/** A freshly opened display gets the latest llamados; a polling one gets the few that are new. */
	private const LIMIT = 30;

	public function __construct(
		private PantallaMapper $pantallas,
		private ServicioLinks $links,
		private LlamadoMapper $llamados,
		private TurnoMapper $turnos,
		private ServicioMapper $servicios,
		private BoxMapper $boxes,
		private Today $today,
	) {
	}

	/**
	 * @return array{pantalla: array{name: string, volume: int, voice: string}, day: string, llamados: list<array<string, mixed>>, cursor: int} day is Y-m-d
	 * @throws DoesNotExistException the pantalla is unknown
	 */
	public function since(string $slug, int $cursor): array {
		$pantalla = $this->pantallas->findBySlug($slug);
		$servicioIds = $this->links->ids(ServicioLinks::PANTALLA, (int)$pantalla->getId());

		$day = $this->today->day();
		$out = [];
		$last = $cursor;
		$boxNames = null;
		$own = null;
		foreach ($this->llamados->findSince($servicioIds, $day, $cursor, self::LIMIT) as $llamado) {
			$turno = $this->turnos->find($llamado->getTurnoId());
			$servicio = $this->servicios->find($llamado->getServicioId());
			$boxNames ??= $this->boxNames();
			// A Box deleted after it called still shows its old llamados, under a generic name.
			$box = $boxNames[$llamado->getBoxId()] ?? 'Ventanilla';
			$own ??= $this->links->ownByBox();
			$ownId = $own[$llamado->getBoxId()] ?? $llamado->getServicioId();
			$boxServicio = $ownId === $llamado->getServicioId() ? null : $this->servicios->find($ownId)->getName();
			$out[] = [
				'id' => (int)$llamado->getId(),
				'label' => TurnoLabel::of($servicio->getPrefix(), $turno->getPreferente(), $turno->getSeq()),
				'spoken' => TurnoLabel::spoken($servicio->getName(), $turno->getPreferente(), $turno->getSeq(), SpokenPlace::of($box, array_values($boxNames), $boxServicio)),
				'servicio' => $servicio->getName(),
				'color' => $servicio->getColor(),
				'preferente' => $turno->getPreferente(),
				'box' => $box,
				'boxServicio' => $boxServicio,
				'calledAt' => $llamado->getCalledAt(),
			];
			$last = max($last, (int)$llamado->getId());
		}

		return [
			'pantalla' => ['name' => $pantalla->getName(), 'volume' => $pantalla->getVolume(), 'voice' => $pantalla->getVoice()],
			'day' => $day,
			'llamados' => $out,
			'cursor' => $last,
		];
	}

	/** @return array<int, string> every Box's name, by Box id */
	private function boxNames(): array {
		$names = [];
		foreach ($this->boxes->findAll() as $box) {
			$names[(int)$box->getId()] = $box->getName();
		}

		return $names;
	}
}
