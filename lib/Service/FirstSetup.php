<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Service;

use OCA\Totem\AppInfo\Application;
use OCA\Totem\Domain\SectorDefaults;
use OCA\Totem\Exception\Refused;
use OCP\AppFramework\Db\TTransactional;
use OCP\IAppConfig;
use OCP\IDBConnection;

/**
 * The starting set of a new centre: a unidad with its «Ventanilla 1» per sector, «Pantalla 1» and «Tótem 1». It is
 * created once, and only while Tótem is empty, so nothing a person renamed or deleted comes back.
 */
class FirstSetup {
	use TTransactional;

	private const RAN = 'first_setup';

	public function __construct(
		private ServicioService $servicios,
		private BoxService $boxes,
		private PantallaService $pantallas,
		private TotemService $totems,
		private IAppConfig $config,
		private IDBConnection $db,
	) {
	}

	/**
	 * All of the set or nothing, in one transaction with the mark that it ran.
	 *
	 * @param list<string> $names the sectores
	 * @return array{created: int, leftOut: list<array{string, string}>}|null how many unidades, and each name left out
	 *                                                                        with its refusal; null when it creates nothing
	 */
	public function run(array $names): ?array {
		return $this->atomic(function () use ($names): ?array {
			$done = $this->isNew() ? $this->create($names) : null;
			$this->config->setValueBool(Application::APP_ID, self::RAN, true);

			return $done;
		}, $this->db);
	}

	private function isNew(): bool {
		return !$this->config->getValueBool(Application::APP_ID, self::RAN)
			&& [...$this->servicios->list(), ...$this->boxes->list(), ...$this->pantallas->list(), ...$this->totems->list()] === [];
	}

	/**
	 * @param list<string> $names
	 * @return array{created: int, leftOut: list<array{string, string}>}
	 */
	private function create(array $names): array {
		$prefixes = $leftOut = [];
		// A colour that a sector is named after is not free for the others, also those before it.
		$colors = array_values(array_filter(array_map(SectorDefaults::namedColor(...), $names)));
		foreach ($names as $name) {
			$prefix = SectorDefaults::prefix($name, $prefixes);
			$color = SectorDefaults::color($name, $colors);
			try {
				$servicio = $this->servicios->create(['name' => $name, 'prefix' => $prefix, 'color' => $color, 'opens' => '08:00', 'closes' => '20:00', 'isSector' => true]);
			} catch (Refused $e) {
				$leftOut[] = [$name, $e->getMessage()];
				continue;
			}
			$this->boxes->create(['name' => 'Ventanilla 1', 'servicioIds' => [$servicio['id']]]);
			$prefixes[] = $prefix;
			if (SectorDefaults::namedColor($name) === null) {
				$colors[] = $color;
			}
		}
		$this->pantallas->create(['name' => 'Pantalla 1']);
		$this->totems->create(['name' => 'Tótem 1']);

		return ['created' => count($prefixes), 'leftOut' => $leftOut];
	}
}
