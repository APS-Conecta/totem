<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Controller\CallController;
use OCA\Totem\Db\Servicio;
use OCA\Totem\Service\BoxService;
use OCA\Totem\Service\StatsService;
use OCP\IRequest;
use OCP\Server;

/** What `GET /console/{boxId}/state` says of the box's day: how many turnos it closed, by outcome, and the last three. */
final class ConsoleStateTest extends IntegrationTestCase {
	private Servicio $farmacia;
	private Servicio $vacunatorio;
	private int $box;

	protected function setUp(): void {
		parent::setUp();
		$this->now = $this->momentOf(self::DAY, '10:00');
		$this->farmacia = $this->servicio();
		$this->vacunatorio = $this->servicio('Vacunatorio', 'VAC');
		$this->box = $this->box('Ventanilla 1', $this->farmacia, $this->vacunatorio);
	}

	public function testItCountsTheTurnosTheBoxClosedThatDayAndListsTheLastThreeNewestFirst(): void {
		$other = $this->box('Ventanilla 1', $this->vacunatorio);
		$this->close($this->box, $this->farmacia, 1, 'finish');
		$this->close($this->box, $this->farmacia, 2, 'absent');
		$third = $this->close($this->box, $this->farmacia, 3, 'finish');
		$fourth = $this->close($this->box, $this->vacunatorio, 1, 'finish');
		$this->close($other, $this->vacunatorio, 2, 'absent');
		$fifth = $this->close($this->box, $this->farmacia, 4, 'absent');
		// One the box holds and one that waits: neither is closed.
		$this->turno($this->farmacia, false, 5, $this->now);
		$this->turno($this->farmacia, false, 6, $this->now);
		$this->calls()->callNext($this->box);

		$state = $this->state($this->box);
		$this->assertSame(['atendidos' => 3, 'noShow' => 2], $this->figures($state));
		$this->assertSame([
			['id' => $fifth, 'label' => 'FAR-G-004', 'servicio' => 'Farmacia', 'color' => '#0b6e69', 'preferente' => false, 'estado' => 'no_show'],
			['id' => $fourth, 'label' => 'VAC-G-001', 'servicio' => 'Vacunatorio', 'color' => '#0b6e69', 'preferente' => false, 'estado' => 'completed'],
			['id' => $third, 'label' => 'FAR-G-003', 'servicio' => 'Farmacia', 'color' => '#0b6e69', 'preferente' => false, 'estado' => 'completed'],
		], $state['last']);

		// The two boxes together closed what the statistics count.
		$this->assertSame(['atendidos' => 0, 'noShow' => 1], $this->figures($this->state($other)));
		$this->assertSame(['atendidos' => 3, 'noShow' => 3], $this->counted(self::DAY));
	}

	public function testATurnoCountsOnItsOwnDiaWhenItIsClosedOnTheNextAsInTheStatistics(): void {
		$this->close($this->box, $this->farmacia, 1, 'absent');
		$this->turno($this->farmacia, false, 2, $this->now);
		$this->calls()->callNext($this->box);
		$this->calls()->start($this->box);

		$nextDay = $this->dayMovedBy(1);
		$this->now = $this->momentOf($nextDay, '00:01');
		$answer = $this->calls()->finish($this->box);

		$this->assertSame(['atendidos' => 0, 'noShow' => 0], $this->figures($answer));
		$this->assertSame([], $answer['last']);
		$this->assertSame(['atendidos' => 0, 'noShow' => 0], $this->counted($nextDay));
		$this->now = $this->momentOf(self::DAY, '23:59');
		$this->assertSame(['atendidos' => 1, 'noShow' => 1], $this->figures($this->state($this->box)));
		$this->assertSame(['atendidos' => 1, 'noShow' => 1], $this->counted(self::DAY));
	}

	public function testItNamesTheTurnosOfAServicioTheBoxNoLongerHelps(): void {
		$this->close($this->box, $this->vacunatorio, 1, 'finish');
		$this->turno($this->vacunatorio, false, 2, $this->now);
		$this->calls()->callNext($this->box);
		Server::get(BoxService::class)->update($this->box, ['name' => 'Ventanilla 1', 'servicioIds' => [(int)$this->farmacia->getId()]]);

		$state = $this->state($this->box);
		$this->assertSame('VAC-G-002', $state['current']['label']);
		$this->assertSame(['VAC-G-001'], array_column($state['last'], 'label'));
	}

	public function testTheThreatModelNamesEveryFieldOfTheState(): void {
		$this->close($this->box, $this->farmacia, 1, 'finish');
		$this->turno($this->farmacia, false, 2, $this->now);
		$idle = $this->state($this->box);
		$held = $this->calls()->callNext($this->box);

		$this->assertThreatModelNames('A ventanilla\'s state', [$idle, $idle['box'], $idle['waiting'][0], $idle['next'], $idle['last'][0], $held['current']]);
	}

	/** Issues a general turno, calls it at the box a second later and closes it with this action; answers its id. */
	private function close(int $box, Servicio $servicio, int $seq, string $action): int {
		$id = (int)$this->turno($servicio, false, $seq, $this->now)->getId();
		$this->now++;
		$this->assertSame($id, $this->calls()->callNext($box)['current']['id']);
		if ($action === 'finish') {
			$this->calls()->start($box);
		}
		$this->calls()->$action($box);

		return $id;
	}

	/** @return array<string, mixed> */
	private function state(int $box): array {
		return (new CallController(Server::get(IRequest::class), $this->calls(), Server::get(BoxService::class)))->state($box)->getData();
	}

	/** @return array{atendidos: int, noShow: int} of a state */
	private function figures(array $state): array {
		return ['atendidos' => $state['atendidos'], 'noShow' => $state['noShow']];
	}

	/** @return array{atendidos: int, noShow: int} what Estadísticas counts that day */
	private function counted(string $day): array {
		return $this->figures(Server::get(StatsService::class)->board('day', $day)['total']['total']);
	}
}
