<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Controller\CallController;
use OCA\Totem\Db\Servicio;
use OCA\Totem\Db\Turno;
use OCA\Totem\Db\TurnoMapper;
use OCA\Totem\Domain\Estado;
use OCA\Totem\Service\BoxService;
use OCA\Totem\Service\StatsService;
use OCP\IRequest;
use OCP\Server;

/**
 * What `GET /console/{boxId}/state` says of the box's day: how many turnos it closed, by outcome, the last three, and
 * the skipped turnos of its unidades.
 */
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

	public function testASkippedTurnoFreesTheBoxAndIsListedAtEveryBoxOfItsUnidadTheOneSkippedFirstOnTop(): void {
		$other = $this->box('Ventanilla 2', $this->farmacia);
		$elsewhere = $this->box('Ventanilla 1', $this->vacunatorio);
		$second = $this->called($other, 1);
		$first = $this->called($this->box, 2);
		$this->skip($this->box, $first);
		$this->now += 60;
		$this->skip($other, $second);
		$this->now += 119;

		$row = ['servicio' => 'Farmacia', 'color' => '#0b6e69', 'preferente' => false];
		$skipped = [
			['id' => $first, 'label' => 'FAR-G-002', ...$row, 'skippedMinutes' => 2],
			['id' => $second, 'label' => 'FAR-G-001', ...$row, 'skippedMinutes' => 1],
		];
		foreach ([$this->box, $other] as $box) {
			$state = $this->state($box);
			$this->assertSame($skipped, $state['skipped']);
			$this->assertSame([null, null, [], []], [$state['current'], $state['next'], $state['waiting'], $state['last']]);
			$this->assertSame(['atendidos' => 0, 'noShow' => 0], $this->figures($state));
		}
		$this->assertSame([], $this->state($elsewhere)['skipped']);
		$overview = $this->calls()->overview([]);
		$this->assertSame([0, 0], array_column($overview['servicios'], 'waiting'));
	}

	public function testASkippedTurnoStillCountsAsACallInTheOrderOfCalls(): void {
		foreach ([1, 2, 3] as $seq) {
			$this->turno($this->farmacia, true, $seq, $this->now);
		}
		$general = $this->turno($this->farmacia, false, 1, $this->now);

		foreach ([1, 2] as $ignored) {
			$this->now++;
			$state = $this->skip($this->box, $this->calls()->callNext($this->box)['current']['id']);
		}

		$this->assertSame($general->getId(), $state['next']['id'], 'after two preferentes it is the turn of a general');
	}

	public function testASkippedTurnoIsCalledFromAnotherBoxOfItsUnidadAndCanBeSkippedAgain(): void {
		$other = $this->box('Ventanilla 2', $this->farmacia);
		$id = $this->called($this->box, 1);
		$this->skip($this->box, $id);
		$this->now += 600;

		$state = $this->call($other, $id);

		$this->assertSame([$id, 'called', $this->now], [$state['current']['id'], $state['current']['estado'], $state['current']['since']]);
		$this->assertSame([[], []], [$state['skipped'], $this->state($this->box)['skipped']]);
		$turno = $this->find($id);
		$this->assertNull($turno->getFinishedAt());
		$this->assertSame(2, $this->llamadosOf($turno), 'the pantalla announces this call as any other');

		$this->now += 60;
		$again = $this->skip($other, $id);
		$this->assertNull($again['current']);
		$this->assertSame([[$id, 0]], array_map(static fn (array $t) => [$t['id'], $t['skippedMinutes']], $again['skipped']));
	}

	public function testAPreferenteCalledByHandAndAnotherPreferenteMakeAGeneralDue(): void {
		foreach ([1, 2, 3, 4] as $seq) {
			$preferentes[$seq] = $this->turno($this->farmacia, true, $seq, $this->now)->getId();
			$this->turno($this->farmacia, false, $seq, $this->now);
		}
		$this->calls()->callNext($this->box);
		$this->skip($this->box, $preferentes[1]);
		$this->assertSame('FAR-P-002', $this->callAndClose($this->box));
		$this->assertSame('FAR-G-001', $this->callAndClose($this->box));

		$this->now++;
		$this->call($this->box, $preferentes[1]);
		$this->calls()->absent($this->box);
		$this->assertSame('FAR-P-003', $this->callAndClose($this->box));

		$this->assertSame('FAR-G-002', $this->state($this->box)['next']['label']);
	}

	public function testATurnoTheBoxCannotCallByHandIsRefusedAndStaysAsItWas(): void {
		$notListed = 'Ese turno no está en “Saltados” de esta ventanilla.';
		$waits = $this->turno($this->farmacia, false, 1, $this->now)->getId();
		$this->assertStays($waits, $notListed, 'one that waits', 'call');
		$yesterdays = $this->turnoEnded($this->farmacia, false, 1, Estado::Skipped, $this->dayMovedBy(-1))->getId();
		$this->assertStays($yesterdays, $notListed, 'of another Día', 'call');
		$foreign = $this->turnoEnded($this->servicio('Dental', 'DEN'), false, 1, Estado::Skipped, self::DAY)->getId();
		$this->assertStays($foreign, $notListed, 'of a unidad the box does not attend', 'call');
		$this->assertSame($notListed, $this->refusal(fn () => $this->calls()->callSkipped($this->box, $foreign + 1)), 'one that does not exist');

		$taken = $this->turnoEnded($this->farmacia, false, 2, Estado::Skipped, self::DAY)->getId();
		$this->call($this->box('Ventanilla 2', $this->farmacia), $taken);
		$this->assertStays($taken, 'Otra ventanilla ya llamó ese turno.', 'one that another box holds', 'call');
		$this->assertNull($this->state($this->box)['current']);

		$skipped = $this->turnoEnded($this->farmacia, false, 3, Estado::Skipped, self::DAY)->getId();
		$this->calls()->callNext($this->box);
		$this->assertStays($skipped, 'Finaliza la atención del turno actual o marca “No se presentó” antes de llamar otro.', 'with a turno held', 'call');
	}

	public function testAFreeBoxSkipsTheTurnoThatIsNextWithoutCallingIt(): void {
		$next = $this->turno($this->farmacia, false, 1, $this->now);
		$after = $this->turno($this->farmacia, false, 2, $this->now);
		$this->now += 60;

		$state = $this->skip($this->box, $next->getId());

		$this->assertNull($state['current']);
		$this->assertSame($after->getId(), $state['next']['id']);
		$this->assertSame(['FAR-G-002'], array_column($state['waiting'], 'label'));
		$this->assertSame([['FAR-G-001', 0]], array_map(static fn (array $t) => [$t['label'], $t['skippedMinutes']], $state['skipped']));
		$this->assertSame(0, $this->llamadosOf($next));
	}

	public function testATurnoSkippedWithoutACallDoesNotCountInTheOrderOfCalls(): void {
		foreach ([1, 2, 3, 4] as $seq) {
			$preferentes[$seq] = $this->turno($this->farmacia, true, $seq, $this->now)->getId();
			$generales[$seq] = $this->turno($this->farmacia, false, $seq, $this->now)->getId();
		}

		$this->assertSame('FAR-P-001', $this->callAndClose($this->box));
		$this->assertSame('FAR-P-003', $this->skip($this->box, $preferentes[2])['next']['label'], 'one preferente was called, so another is due');
		$this->assertSame('FAR-P-003', $this->callAndClose($this->box));
		$this->assertSame('FAR-G-002', $this->skip($this->box, $generales[1])['next']['label'], 'two preferentes were called, so a general is still due');
		$this->assertSame('FAR-G-002', $this->callAndClose($this->box));
		$this->assertSame('FAR-P-004', $this->state($this->box)['next']['label']);
	}

	public function testATurnoTheBoxCannotSkipIsRefusedAndStaysAsItWas(): void {
		$other = $this->box('Ventanilla 2', $this->farmacia);
		$foreign = $this->turno($this->servicio('Dental', 'DEN'), false, 1, $this->now);
		$this->assertStays($foreign->getId(), 'El turno ya cambió. Actualiza la pantalla.', 'of a unidad the box does not attend, with nobody waiting here');

		$inAttention = $this->called($this->box, 1);
		$this->calls()->start($this->box);
		$this->assertStays($inAttention, 'No hay un turno llamado para saltar.', 'in attention');
		$this->calls()->finish($this->box);

		$held = $this->called($other, 2);
		$this->assertStays($held, 'El turno ya cambió. Actualiza la pantalla.', 'held by another box, with none here');
		$own = $this->called($this->box, 3);
		$this->assertStays($held, 'El turno ya cambió. Actualiza la pantalla.', 'held by another box, with one here');
		$this->assertStays($inAttention, 'El turno ya cambió. Actualiza la pantalla.', 'the one of a late press');
		$this->assertSame(Estado::Called->value, $this->find($own)->getEstado(), 'the turno the box holds is not skipped in its place');

		$this->calls()->absent($this->box);
		$general = $this->turno($this->farmacia, false, 4, $this->now);
		$preferente = $this->turno($this->farmacia, true, 1, $this->now);
		$this->assertStays($general->getId(), 'El turno ya cambió. Actualiza la pantalla.', 'one that waits and is not the next');
		$this->assertSame(Estado::Waiting->value, $this->find($preferente->getId())->getEstado(), 'the next one is not skipped in its place');
	}

	public function testAHeldTurnoOfAUnidadTheBoxNoLongerAttendsCannotBeSkipped(): void {
		$held = $this->called($this->box, 1);
		Server::get(BoxService::class)->update($this->box, ['name' => 'Ventanilla 1', 'servicioIds' => [(int)$this->vacunatorio->getId()]]);

		$this->assertStays($held, 'Esta ventanilla ya no atiende la unidad de este turno. Usa “Iniciar atención” o “No se presentó”.', 'of a unidad the box no longer attends');
	}

	public function testASkippedTurnoCountsAsNoSePresentoOnceCalledAndAsSinAtenderWhenNeverCalled(): void {
		$this->close($this->box, $this->farmacia, 1, 'finish');
		$this->close($this->box, $this->farmacia, 2, 'absent');
		$this->skip($this->box, $this->called($this->box, 3));
		$this->skip($this->box, $this->turno($this->farmacia, false, 4, $this->now)->getId());
		$this->turno($this->farmacia, false, 5, $this->now);

		$stats = Server::get(StatsService::class);
		$this->assertSame(['emitidos' => 5, 'atendidos' => 1, 'noShow' => 2, 'sinAtender' => 2], $stats->board('day', self::DAY)['total']['total']);
		$this->assertStringContainsString(self::DAY . ';Unidad;Farmacia;General;5;1;2;2' . "\n", $stats->csv('day', self::DAY)['content']);
	}

	public function testTheThreatModelNamesEveryFieldOfTheState(): void {
		$this->close($this->box, $this->farmacia, 1, 'finish');
		$this->skip($this->box, $this->called($this->box, 3));
		$this->turno($this->farmacia, false, 2, $this->now);
		$idle = $this->state($this->box);
		$held = $this->calls()->callNext($this->box);

		$this->assertThreatModelNames('A ventanilla\'s state', [$idle, $idle['box'], $idle['waiting'][0], $idle['next'], $idle['last'][0], $idle['skipped'][0], $held['current']]);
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

	/** Issues a general turno of the farmacia and calls it at the box; answers its id. */
	private function called(int $box, int $seq): int {
		$id = (int)$this->turno($this->farmacia, false, $seq, $this->now)->getId();
		$this->assertSame($id, $this->calls()->callNext($box)['current']['id']);

		return $id;
	}

	private function find(int $turno): Turno {
		return Server::get(TurnoMapper::class)->find($turno);
	}

	/** The box may not do this action, skip or call, on this turno: it is refused with the sentence, and nothing of it changes. */
	private function assertStays(int $turno, string $sentence, string $why, string $action = 'skip'): void {
		$before = $this->find($turno);
		$answer = $this->console()->$action($this->box, $turno);
		$this->assertSame([422, ['message' => $sentence]], [$answer->getStatus(), $answer->getData()], $why);
		$this->assertEquals($before, $this->find($turno), $why);
	}

	/** @return array<string, mixed> the box's state after it skips the turno */
	private function skip(int $box, int $turno): array {
		$answer = $this->console()->skip($box, $turno);
		$this->assertSame(200, $answer->getStatus());

		return $answer->getData();
	}

	/** @return array<string, mixed> the box's state after it calls the skipped turno */
	private function call(int $box, int $turno): array {
		$answer = $this->console()->call($box, $turno);
		$this->assertSame(200, $answer->getStatus());

		return $answer->getData();
	}

	/** @return array<string, mixed> */
	private function state(int $box): array {
		return $this->console()->state($box)->getData();
	}

	private function console(): CallController {
		return new CallController(Server::get(IRequest::class), $this->calls(), Server::get(BoxService::class));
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
