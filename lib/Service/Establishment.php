<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Service;

use OCP\Defaults;
use OCP\IAppConfig;

/** Whose Tótem this is: one establishment per instance (docs/adr/0001-native-nextcloud-app.md). */
class Establishment {
	public function __construct(
		private IAppConfig $config,
		private Defaults $defaults,
	) {
	}

	/** The short name the suite keeps in its own app's settings, or the instance's name when it holds none. */
	public function name(): string {
		$name = trim($this->config->getValueString('aps_suite', 'establishment_name'));

		return $name === '' ? $this->defaults->getName() : $name;
	}
}
