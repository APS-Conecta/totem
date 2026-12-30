<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Db\Pantalla;
use OCA\Totem\Db\PantallaMapper;
use OCA\Totem\Db\Servicio;
use OCA\Totem\Db\ServicioLinks;
use OCA\Totem\Db\TurnoMapper;
use OCA\Totem\Service\BoxService;
use OCA\Totem\Service\StatsService;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * A box at midnight, against real PostgreSQL: the clock moves from D 23:55 to
 * D+1 00:01 while the box holds a turno. The box keeps that turno until it is
 * closed; a turno left waiting ends with its Día (CONTEXT.md, Día).
 */
final class CallAcrossTheDiaTest extends IntegrationTestCase {
	private string $nextDay;
	private TurnoMapper $turnos;
	private BoxService $boxes;
	private Servicio $farmacia;
	private int $boxId;

	protected function setUp(): void {
		parent::setUp();
		$this->nextDay = $this->dayMovedBy(1);
		$this->turnos = Server::get(TurnoMapper::class);
		$links = Server::get(ServicioLinks::class);
		$this->boxes = Server::get(BoxService::class);

		$this->at(self::DAY, '23:55');
		$this->farmacia = $this->servicio();
		$this->boxId = $this->boxes->create(['name' => 'Box 1', 'servicioIds' => [$this->farmacia->getId()]])['id'];
		$pantalla = new Pantalla();
		$pantalla->setSlug('sala');
		$pantalla->setName('Sala');
		$pantalla->setVolume(70);
		$pantalla->setVoice('hombre');
		Server::get(PantallaMapper::class)->insert($pantalla);
		$links->replace(ServicioLinks::PANTALLA, (int)$pantalla->getId(), [(int)$this->farmacia->getId()]);
	}

	public function testATurnoStartedBeforeMidnightIsFinishedAfterIt(): void {
		$turno = $this->turno($this->farmacia, false, 40, $this->now);
		$this->calls()->callNext($this->boxId);
		$this->calls()->start($this->boxId);

		$this->at($this->nextDay, '00:01');
		$this->calls()->finish($this->boxId);

		$this->assertSame('completed', $this->turnos->find($turno->getId())->getEstado());
		$this->assertSame(['emitidos' => 1, 'atendidos' => 1, 'noShow' => 0, 'sinAtender' => 0], $this->totals(self::DAY));
	}

	public function testACalledTurnoFromTheDayBeforeStaysTheBoxsCurrentTurno(): void {
		$held = $this->turno($this->farmacia, false, 40, $this->now);
		$this->calls()->callNext($this->boxId);

		$this->at($this->nextDay, '00:01');
		$waiting = $this->turno($this->farmacia, false, 1, $this->now, $this->nextDay);
		$current = $this->calls()->state($this->boxId)['current'];

		$this->assertNotNull($current, 'the box lost the turno it holds');
		$this->assertSame($held->getId(), $current['id']);
		$this->assertSame('called', $current['estado']);
		$this->assertSame('Finaliza la atención del turno actual o marca “No se presentó” antes de llamar otro.', $this->refusal(fn () => $this->calls()->callNext($this->boxId)));
		$this->assertSame('waiting', $this->turnos->find($waiting->getId())->getEstado());
	}

	/**
	 * @return array<string, array{string, string, int, int}> the action, the estado it leaves, the turno's
	 *                                                        llamados on its own Día and on the next one
	 */
	public static function closings(): array {
		return [
			'calling it again' => ['recall', 'called', 1, 1],
			'starting its service' => ['start', 'in_service', 1, 0],
			'No se presentó' => ['absent', 'no_show', 1, 0],
		];
	}

	#[DataProvider('closings')]
	public function testACalledTurnoFromTheDayBeforeCanBeClosedOnTheNext(string $action, string $estado, int $llamadosThatDia, int $llamadosTheNextDia): void {
		$turno = $this->turno($this->farmacia, false, 40, $this->now);
		$this->calls()->callNext($this->boxId);

		$this->at($this->nextDay, '00:01');
		$this->calls()->$action($this->boxId);

		$this->assertSame($estado, $this->turnos->find($turno->getId())->getEstado());
		$this->assertSame($llamadosThatDia, $this->llamadosOf($turno));
		$this->assertSame($llamadosTheNextDia, $this->llamadosOf($turno, $this->nextDay));
	}

	public function testACalledTurnoFromTheDayBeforeCannotBeSkippedOnTheNext(): void {
		$turno = $this->turno($this->farmacia, false, 40, $this->now);
		$this->calls()->callNext($this->boxId);
		$held = $this->turnos->find($turno->getId());

		$this->at($this->nextDay, '00:01');

		$this->assertSame(
			'Este turno es de un día anterior y ya no se podría volver a llamar. Usa “Iniciar atención” o “No se presentó”.',
			$this->refusal(fn () => $this->calls()->skip($this->boxId, $turno->getId())),
		);
		$this->assertEquals($held, $this->turnos->find($turno->getId()));
	}

	public function testASkippedTurnoIsNotListedOnTheNextDia(): void {
		$turno = $this->turno($this->farmacia, false, 40, $this->now);
		$this->calls()->callNext($this->boxId);
		$this->assertSame(['FAR-G-040'], array_column($this->calls()->skip($this->boxId, $turno->getId())['skipped'], 'label'));

		$this->at($this->nextDay, '00:01');

		$this->assertSame([], $this->calls()->state($this->boxId)['skipped']);
		$this->assertSame(['emitidos' => 1, 'atendidos' => 0, 'noShow' => 1, 'sinAtender' => 0], $this->totals(self::DAY));
	}

	public function testTheFeedCarriesARecallOfATurnoHeldAcrossTheDia(): void {
		$this->turno($this->farmacia, false, 40, $this->now);
		$this->calls()->callNext($this->boxId);
		$first = $this->feed()->since('sala', 0)['llamados'][0]['id'];

		$this->at($this->nextDay, '00:01');
		$this->calls()->recall($this->boxId);

		$answer = $this->feed()->since('sala', 0);

		$this->assertSame($this->nextDay, $answer['day']);
		$this->assertCount(1, $answer['llamados'], 'the feed carries the recall, not the call made the Día before');
		$this->assertSame([
			'id' => $first + 1,
			'label' => 'FAR-G-040',
			'spoken' => 'Farmacia, general 40. Dirígete a ventanilla.',
			'servicio' => 'Farmacia',
			'color' => '#0b6e69',
			'preferente' => false,
			'box' => 'Box 1',
			'boxServicio' => null,
			'calledAt' => $this->now,
		], $answer['llamados'][0]);
		$this->assertSame($first + 1, $answer['cursor']);
	}

	public function testABoxHoldingATurnoFromAnEarlierDiaCannotBeDeleted(): void {
		$this->turno($this->farmacia, false, 40, $this->now);
		$this->calls()->callNext($this->boxId);

		$this->at($this->nextDay, '00:01');

		$this->assertSame('Esta ventanilla tiene un turno en curso.', $this->refusal(fn () => $this->boxes->delete($this->boxId)));
	}

	public function testATurnoLeftWaitingEndsWithItsDia(): void {
		$this->at(self::DAY, '23:59');
		$this->turno($this->farmacia, false, 41, $this->now);

		$this->at($this->nextDay, '00:01');

		$this->assertSame([], $this->calls()->state($this->boxId)['waiting']);
		$this->assertSame('No hay turnos en espera.', $this->refusal(fn () => $this->calls()->callNext($this->boxId)));
		$this->assertSame(['emitidos' => 1, 'atendidos' => 0, 'noShow' => 0, 'sinAtender' => 1], $this->totals(self::DAY));
	}

	/** Move the clock to this day and time in the instance's time zone. */
	private function at(string $day, string $time): void {
		$this->now = $this->momentOf($day, $time);
	}

	/** @return array{emitidos: int, atendidos: int, noShow: int, sinAtender: int} the statistics board's totals for the day */
	private function totals(string $day): array {
		return Server::get(StatsService::class)->board('day', $day)['total']['total'];
	}
}
