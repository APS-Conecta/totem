<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Unit\Controller;

use OCA\Totem\Controller\TurnoController;
use OCA\Totem\Exception\Refused;
use OCA\Totem\Service\ServicioService;
use OCA\Totem\Service\Today;
use OCA\Totem\Service\TotemService;
use OCA\Totem\Service\TurnoService;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Http;

class TurnoControllerTest extends ControllerTestCase {
	/** The server's clock, on 18 October 2026 at 10:00. */
	private function clock(): Today {
		$today = $this->createStub(Today::class);
		$today->method('day')->willReturn('2026-10-18');
		$today->method('time')->willReturn('10:00');

		return $today;
	}

	public function testItIssuesATurnoAndAnswersItsLabel(): void {
		$turnos = $this->createMock(TurnoService::class);
		$turnos->expects($this->once())->method('issue')->with(3, true)->willReturn(['id' => 1, 'label' => 'FAR-P-001', 'servicio' => 'Farmacia', 'preferente' => true]);
		$controller = new TurnoController($this->request(), $turnos, $this->createMock(ServicioService::class), $this->createMock(TotemService::class), $this->clock());

		$response = $controller->create(3, true);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame('FAR-P-001', $response->getData()['label']);
	}

	public function testTheTotemTheTicketIsTakenAtTravelsToTheService(): void {
		$turnos = $this->createMock(TurnoService::class);
		$turnos->expects($this->once())->method('issue')->with(3, false, 'sala')->willReturn(['id' => 1, 'label' => 'FAR-G-001', 'servicio' => 'Farmacia', 'preferente' => false, 'printed' => true]);
		$controller = new TurnoController($this->request(), $turnos, $this->createMock(ServicioService::class), $this->createMock(TotemService::class), $this->clock());

		$this->assertTrue($controller->create(3, false, 'sala')->getData()['printed']);
	}

	public function testARefusalIsA422WithItsSentence(): void {
		$turnos = $this->createMock(TurnoService::class);
		$turnos->method('issue')->willThrowException(new Refused('Farmacia atiende de 07:30 a 16:30.'));
		$controller = new TurnoController($this->request(), $turnos, $this->createMock(ServicioService::class), $this->createMock(TotemService::class), $this->clock());

		$response = $controller->create(3, true);

		$this->assertSame(Http::STATUS_UNPROCESSABLE_ENTITY, $response->getStatus());
		$this->assertSame(['message' => 'Farmacia atiende de 07:30 a 16:30.'], $response->getData());
	}

	public function testAnUnknownServicioIsA404(): void {
		$turnos = $this->createMock(TurnoService::class);
		$turnos->method('issue')->willThrowException(new DoesNotExistException('x'));
		$controller = new TurnoController($this->request(), $turnos, $this->createMock(ServicioService::class), $this->createMock(TotemService::class), $this->clock());

		$this->assertSame(Http::STATUS_NOT_FOUND, $controller->create(99, false)->getStatus());
	}

	public function testTheTotemListsTheServiciosItMayOffer(): void {
		$servicios = $this->createMock(ServicioService::class);
		$servicios->method('forTotem')->willReturn([['id' => 1, 'name' => 'Farmacia', 'prefix' => 'FAR', 'color' => '#0b6e69']]);
		$controller = new TurnoController($this->request(), $this->createMock(TurnoService::class), $servicios, $this->createMock(TotemService::class), $this->clock());

		$this->assertSame('Farmacia', $controller->servicios()->getData()[0]['name']);
	}

	public function testAKioskIsOfferedOnlyTheUnidadesItsTotemLists(): void {
		$totems = $this->createMock(TotemService::class);
		$totems->expects($this->once())->method('offeredBy')->with('sala')->willReturn([1]);
		$servicios = $this->createMock(ServicioService::class);
		$servicios->expects($this->once())->method('forTotem')->with('2026-10-18', '10:00', [1])->willReturn([['id' => 1, 'name' => 'Farmacia', 'prefix' => 'FAR', 'color' => '#0b6e69']]);
		$controller = new TurnoController($this->request(), $this->createMock(TurnoService::class), $servicios, $totems, $this->clock());

		$this->assertSame('Farmacia', $controller->servicios('sala')->getData()[0]['name']);
	}

	public function testTheDefaultKioskIsOfferedEveryActiveUnidad(): void {
		$servicios = $this->createMock(ServicioService::class);
		$servicios->expects($this->once())->method('forTotem')->with('2026-10-18', '10:00', [])->willReturn([]);
		$controller = new TurnoController($this->request(), $this->createMock(TurnoService::class), $servicios, $this->createMock(TotemService::class), $this->clock());

		$controller->servicios();
	}

	public function testAnUnknownTotemIsA404WithASentence(): void {
		$totems = $this->createMock(TotemService::class);
		$totems->method('offeredBy')->willThrowException(new DoesNotExistException('x'));
		$controller = new TurnoController($this->request(), $this->createMock(TurnoService::class), $this->createMock(ServicioService::class), $totems, $this->clock());

		$response = $controller->servicios('borrado');

		$this->assertSame(Http::STATUS_NOT_FOUND, $response->getStatus());
		$this->assertSame(['message' => 'Este tótem ya no existe.'], $response->getData());
	}
}
