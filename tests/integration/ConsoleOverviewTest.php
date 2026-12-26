<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Controller\CallController;
use OCA\Totem\Db\Servicio;
use OCA\Totem\Db\ServicioMapper;
use OCA\Totem\Domain\Estado;
use OCA\Totem\Service\BoxService;
use OCP\IRequest;
use OCP\Server;

/** What `GET /console/boxes` answers: each servicio's queue in the order its turnos are called, and each box with the turno it holds. */
final class ConsoleOverviewTest extends IntegrationTestCase {
	private Servicio $farmacia;

	protected function setUp(): void {
		parent::setUp();
		$this->now = $this->momentOf(self::DAY, '10:00');
		$this->farmacia = $this->servicio();
	}

	public function testItCarriesEachServiciosQueueAndTheTurnoEachBoxHolds(): void {
		$vacunatorio = $this->servicio('Vacunatorio', 'VAC');
		$first = $this->box('Ventanilla 1', $this->farmacia, $vacunatorio);
		$second = $this->box('Ventanilla 1', $vacunatorio);
		$this->turno($this->farmacia, false, 9, $this->now - 7200, $this->dayMovedBy(-1));
		$this->turnoEnded($this->farmacia, false, 1, Estado::NoShow, self::DAY);
		$this->turno($this->farmacia, true, 1, $this->now - 1800);
		$general = $this->turno($this->farmacia, false, 2, $this->now - 1500);
		$preferente = $this->turno($this->farmacia, true, 2, $this->now - 299);
		$this->calls()->callNext($first);

		$this->assertSame([
			'servicios' => [
				['id' => (int)$this->farmacia->getId(), 'name' => 'Farmacia', 'color' => '#0b6e69', 'waiting' => 2, 'longestMinutes' => 25, 'next' => [
					['id' => (int)$preferente->getId(), 'label' => 'FAR-P-002', 'servicio' => 'Farmacia', 'color' => '#0b6e69', 'preferente' => true, 'waitedMinutes' => 4],
					['id' => (int)$general->getId(), 'label' => 'FAR-G-002', 'servicio' => 'Farmacia', 'color' => '#0b6e69', 'preferente' => false, 'waitedMinutes' => 25],
				]],
				['id' => (int)$vacunatorio->getId(), 'name' => 'Vacunatorio', 'color' => '#0b6e69', 'waiting' => 0, 'longestMinutes' => 0, 'next' => []],
			],
			'boxes' => [
				['id' => $first, 'name' => 'Ventanilla 1', 'servicioIds' => [(int)$this->farmacia->getId(), (int)$vacunatorio->getId()], 'holds' => 'FAR-P-001'],
				['id' => $second, 'name' => 'Ventanilla 1', 'servicioIds' => [(int)$vacunatorio->getId()], 'holds' => null],
			],
		], $this->overview());
	}

	public function testTheNextTurnosAreTheFirstFiveInTheOrderABoxThenCallsThem(): void {
		$box = $this->box('Ventanilla 1', $this->farmacia);
		foreach ([1, 2, 3, 4] as $seq) {
			$this->turno($this->farmacia, true, $seq, $this->now - 600 + $seq);
		}
		foreach ([1, 2, 3] as $seq) {
			$this->turno($this->farmacia, false, $seq, $this->now - 900 + $seq);
		}
		$this->callAndClose($box); // FAR-P-001: one preferente of the two before a general

		$servicio = $this->overview()['servicios'][0];
		$this->assertSame(6, $servicio['waiting']);
		$next = array_column($servicio['next'], 'label');
		$this->assertSame(['FAR-P-002', 'FAR-G-001', 'FAR-P-003', 'FAR-P-004', 'FAR-G-002'], $next);

		$called = [];
		foreach ($next as $ignored) {
			$called[] = $this->callAndClose($box);
		}
		$this->assertSame($next, $called);
	}

	public function testABoxHoldsATurnoInAttentionAndNoneOnceItIsFinished(): void {
		$box = $this->box('Ventanilla 1', $this->farmacia);
		$this->turno($this->farmacia, false, 1, $this->now);
		$this->calls()->callNext($box);
		$this->calls()->start($box);
		$this->assertSame('FAR-G-001', $this->overview()['boxes'][0]['holds']);

		$this->calls()->finish($box);
		$this->assertNull($this->overview()['boxes'][0]['holds']);
	}

	public function testAServicioSwitchedOffIsListedOnlyWhileItHasABoxOrATurnoWaiting(): void {
		$withBox = $this->servicio('Dental', 'DEN');
		$withTurno = $this->servicio('Esterilización', 'EST');
		$withNeither = $this->servicio('Rayos', 'RAY');
		foreach ([$withBox, $withTurno, $withNeither] as $servicio) {
			$servicio->setActive(false);
			Server::get(ServicioMapper::class)->update($servicio);
		}
		$this->box('Ventanilla 1', $withBox);
		$this->turno($withTurno, false, 1, $this->now);

		$this->assertSame(['Dental', 'Esterilización', 'Farmacia'], array_column($this->overview()['servicios'], 'name'));
	}

	public function testTheThreatModelNamesEveryFieldTheConsoleSends(): void {
		$this->box('Ventanilla 1', $this->farmacia);
		$this->turno($this->farmacia, false, 1, $this->now);
		$overview = $this->overview();
		$model = (string)file_get_contents(__DIR__ . '/../../docs/threat-model.md');
		preg_match('/^- The console\'s overview .*$/m', $model, $paragraph);
		$this->assertNotSame([], $paragraph);

		foreach ([$overview, $overview['servicios'][0], $overview['servicios'][0]['next'][0], $overview['boxes'][0]] as $part) {
			foreach (array_keys($part) as $field) {
				$this->assertStringContainsString("`$field`", $paragraph[0]);
			}
		}
	}

	/** @return array<string, mixed> */
	private function overview(): array {
		return (new CallController(Server::get(IRequest::class), $this->calls(), Server::get(BoxService::class)))->boxes()->getData();
	}

	/** The id of a new box that belongs to the first servicio and helps the rest. */
	private function box(string $name, Servicio ...$servicios): int {
		return Server::get(BoxService::class)->create(['name' => $name, 'servicioIds' => array_map(static fn (Servicio $s) => (int)$s->getId(), $servicios)])['id'];
	}

	/** Calls the box's next turno, a second after the call before, and marks it No se presentó; answers its label. */
	private function callAndClose(int $box): string {
		$this->now++;
		$label = $this->calls()->callNext($box)['current']['label'];
		$this->calls()->absent($box);

		return $label;
	}
}
