<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Controller\TurnoController;
use OCA\Totem\Db\ServicioLinks;
use OCA\Totem\Db\ServicioMapper;
use OCA\Totem\Db\TotemMapper;
use OCA\Totem\Db\TurnoMapper;
use OCA\Totem\Service\ServicioService;
use OCA\Totem\Service\TicketPrinting;
use OCA\Totem\Service\TotemService;
use OCA\Totem\Service\TurnoService;
use OCP\AppFramework\Http;
use OCP\IRequest;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * The totem's list of unidades says each one's hours and whether it is open at the server's clock, and the turno
 * it then asks for is issued or refused by those same hours.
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
		]], $listed);
		if ($open) {
			$this->assertSame('FAR-G-001', $asked->getData()['label']);
		} else {
			$this->assertSame(Http::STATUS_UNPROCESSABLE_ENTITY, $asked->getStatus());
			$this->assertSame(['message' => 'Farmacia atiende de 08:00 a 20:00.'], $asked->getData());
		}
	}

	/** The totem's two calls, on the clock of {@see self::today()}. */
	private function totemCalls(): TurnoController {
		$turnos = new TurnoService(Server::get(ServicioMapper::class), Server::get(TurnoMapper::class), $this->today(), Server::get(TotemMapper::class), Server::get(ServicioLinks::class), Server::get(TicketPrinting::class));

		return new TurnoController(Server::get(IRequest::class), $turnos, Server::get(ServicioService::class), Server::get(TotemService::class), $this->today());
	}
}
