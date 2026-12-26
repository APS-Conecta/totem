<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Db\BoxMapper;
use OCA\Totem\Db\Servicio;
use OCA\Totem\Exception\Refused;
use OCA\Totem\Service\BoxService;
use OCP\Server;

/**
 * Two boxes of one servicio never take one name: the Pantalla and the voice would announce both alike (#38). A box
 * belongs to the first of its servicioIds, and boxes of different servicios may share a name (#234). Names compare the
 * way tótem and pantalla names do, accents, case, spacing and punctuation ignored; a box keeping its own name is accepted.
 */
final class BoxNameTest extends IntegrationTestCase {
	private const TAKEN = 'Ya existe una ventanilla con ese nombre.';

	private BoxService $service;
	private Servicio $servicio;

	protected function setUp(): void {
		parent::setUp();
		$this->service = Server::get(BoxService::class);
		$this->servicio = $this->servicio();
	}

	public function testASecondBoxWithATakenNameIsRefusedAndNotStored(): void {
		$this->service->create($this->data('Box 2'));

		$this->assertSame(self::TAKEN, $this->refusal(fn () => $this->service->create($this->data('Box 2'))));
		$this->assertCount(1, Server::get(BoxMapper::class)->findAll());
	}

	public function testRenamingABoxOntoAnotherBoxsNameInOtherCaseOrAccentsIsRefused(): void {
		$this->service->create($this->data('Box 2'));
		$other = $this->service->create($this->data('Box 3'));

		$this->expectExceptionObject(new Refused(self::TAKEN));
		$this->service->update($other['id'], $this->data('bóx 2'));
	}

	public function testABoxKeepingItsOwnNameIsSaved(): void {
		$box = $this->service->create($this->data('Box 2'));
		$second = $this->servicio('Dental', 'DEN');

		$saved = $this->service->update($box['id'], ['name' => 'Box 2', 'servicioIds' => [$second->getId()]]);

		$this->assertSame(['Box 2', [$second->getId()]], [$saved['name'], $saved['servicioIds']]);
	}

	public function testEachServicioHasItsOwnBoxOfOneNameAndRefusesASecond(): void {
		$dental = $this->servicio('Dental', 'DEN');
		$first = $this->service->create($this->data('Ventanilla 1'));
		$second = $this->service->create($this->data('Ventanilla 1', $dental));

		$this->assertSame([$first, $second], $this->service->list());
		$this->assertSame(self::TAKEN, $this->refusal(fn () => $this->service->create($this->data('ventanilla 1', $dental))));
		$this->assertCount(2, $this->service->list());
	}

	public function testABoxMayHelpAServicioWhoseBoxHasItsName(): void {
		$dental = $this->servicio('Dental', 'DEN');
		$this->service->create($this->data('Ventanilla 1'));
		$other = $this->service->create($this->data('Ventanilla 1', $dental));

		$saved = $this->service->update($other['id'], $this->data('Ventanilla 1', $dental, $this->servicio));

		$this->assertSame([$dental->getId(), $this->servicio->getId()], $saved['servicioIds']);
	}

	public function testMovingABoxToAServicioWhoseBoxHasItsNameIsRefusedAndNotStored(): void {
		$dental = $this->servicio('Dental', 'DEN');
		$this->service->create($this->data('Ventanilla 1'));
		$other = $this->service->create($this->data('Ventanilla 1', $dental, $this->servicio));

		// The same two servicios with the helped one first: the box would belong to it.
		$this->assertSame(self::TAKEN, $this->refusal(fn () => $this->service->update($other['id'], $this->data('Ventanilla 1', $this->servicio, $dental))));
		$this->assertContains($other, $this->service->list());
	}

	/** @return array{name: string, servicioIds: list<int>} a box of the first servicio (the test's own when none is given) that helps the rest */
	private function data(string $name, Servicio ...$servicios): array {
		return ['name' => $name, 'servicioIds' => array_map(static fn (Servicio $s): int => $s->getId(), $servicios ?: [$this->servicio])];
	}
}
