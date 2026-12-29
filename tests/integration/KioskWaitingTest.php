<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Domain\Estado;

/** The totem's list of unidades says how many turnos wait in each one today, and nothing about who holds them. */
final class KioskWaitingTest extends IntegrationTestCase {
	public function testTheListCountsTheTurnosWaitingTodayInEachUnidad(): void {
		$this->now = $this->momentOf(self::DAY, '10:00');
		$farmacia = $this->servicio();
		$this->servicio('Vacunatorio', 'VAC');
		$this->turno($farmacia, false, 1);
		$this->turno($farmacia, true, 1);
		$this->turno($farmacia, false, 9, 1000, $this->dayMovedBy(-1));
		foreach ([Estado::Called, Estado::InService, Estado::Completed, Estado::NoShow, Estado::Skipped] as $i => $estado) {
			$this->turnoEnded($farmacia, false, 2 + $i, $estado, self::DAY);
		}

		$this->assertSame(['Farmacia' => 2, 'Vacunatorio' => 0], $this->waiting());

		$this->totemCalls()->create((int)$farmacia->getId(), false);
		$this->assertSame(['Farmacia' => 3, 'Vacunatorio' => 0], $this->waiting());

		$this->now = $this->momentOf($this->dayMovedBy(1), '10:00');
		$this->assertSame(['Farmacia' => 0, 'Vacunatorio' => 0], $this->waiting());
	}

	public function testASkippedTurnoStillCountsForTheDailyQuota(): void {
		$this->now = $this->momentOf(self::DAY, '10:00');
		$farmacia = $this->servicio(dailyQuota: 1);
		$this->turnoEnded($farmacia, false, 1, Estado::Skipped, self::DAY);

		$this->assertTrue($this->totemCalls()->servicios()->getData()[0]['noneLeft']);
		$this->assertSame('Farmacia ya entregó todos los turnos de hoy.', $this->refusal(fn () => $this->issuing()->issue((int)$farmacia->getId(), false)));
	}

	/** @return array<string, int> what the list says waits, by the unidad's name */
	private function waiting(): array {
		return array_column($this->totemCalls()->servicios()->getData(), 'waiting', 'name');
	}
}
