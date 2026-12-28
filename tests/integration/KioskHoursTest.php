<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Db\ServicioMapper;
use OCA\Totem\Domain\Estado;
use OCP\AppFramework\Http;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * The totem's list of unidades says each one's hours, whether it is open at the server's clock and whether it has
 * none left today, and the turno it then asks for is issued or refused by those same hours and that same count.
 */
final class KioskHoursTest extends IntegrationTestCase {
	/** @return array<string, array{string, bool}> */
	public static function moments(): array {
		return [
			'the minute before it opens' => ['07:59', false],
			'the minute it opens' => ['08:00', true],
			'the minute it closes' => ['20:00', true],
			'the minute after it closes' => ['20:01', false],
		];
	}

	#[DataProvider('moments')]
	public function testTheListAndTheTurnoAgreeOnWhetherAUnidadIsOpen(string $time, bool $open): void {
		$this->now = $this->momentOf(self::DAY, $time);
		$servicio = $this->servicio();
		$servicio->setOpens('08:00');
		$servicio->setCloses('20:00');
		Server::get(ServicioMapper::class)->update($servicio);

		$listed = $this->totemCalls()->servicios()->getData();
		$asked = $this->totemCalls()->create((int)$servicio->getId(), false);

		$this->assertSame([[
			'id' => (int)$servicio->getId(),
			'name' => 'Farmacia',
			'prefix' => 'FAR',
			'color' => '#0b6e69',
			'opens' => '08:00',
			'closes' => '20:00',
			'isOpen' => $open,
			'waiting' => 0,
			'noneLeft' => false,
		]], $listed);
		$this->assertThreatModelNames('The kiosk\'s list', $listed);
		if ($open) {
			$this->assertSame('FAR-G-001', $asked->getData()['label']);
		} else {
			$this->assertSame(Http::STATUS_UNPROCESSABLE_ENTITY, $asked->getStatus());
			$this->assertSame(['message' => 'Farmacia atiende de 08:00 a 20:00.'], $asked->getData());
		}
	}

	public function testTheListAndTheTurnoAgreeOnWhetherAUnidadHasNoneLeft(): void {
		$this->now = $this->momentOf(self::DAY, '10:00');
		$farmacia = $this->servicio(dailyQuota: 2);
		$unlimited = $this->servicio('Vacunatorio', 'VAC');
		$this->turnoEnded($farmacia, false, 1, Estado::Completed, self::DAY);
		$this->turno($farmacia, false, 1, 1000, $this->dayMovedBy(-1));
		$this->turno($unlimited, false, 1);
		$this->turno($unlimited, false, 2);
		$this->assertSame(['Farmacia' => false, 'Vacunatorio' => false], $this->noneLeft(), 'one turno below the quota');

		$last = $this->totemCalls()->create((int)$farmacia->getId(), true);
		$this->assertSame('FAR-P-001', $last->getData()['label']);
		$this->assertSame(['Farmacia' => true, 'Vacunatorio' => false], $this->noneLeft(), 'at the quota');
		$refused = $this->totemCalls()->create((int)$farmacia->getId(), false);
		$this->assertSame(Http::STATUS_UNPROCESSABLE_ENTITY, $refused->getStatus());
		$this->assertSame(['message' => 'Farmacia ya entregó todos los turnos de hoy.'], $refused->getData());

		$this->now = $this->momentOf($this->dayMovedBy(1), '10:00');
		$this->assertSame(['Farmacia' => false, 'Vacunatorio' => false], $this->noneLeft(), 'the next Día');
		$this->assertSame('FAR-G-001', $this->totemCalls()->create((int)$farmacia->getId(), false)->getData()['label']);
	}

	/** @return array<string, bool> whether the list says that none is left, by the unidad's name */
	private function noneLeft(): array {
		return array_column($this->totemCalls()->servicios()->getData(), 'noneLeft', 'name');
	}
}
