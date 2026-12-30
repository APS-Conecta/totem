<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Db\BoxMapper;
use OCA\Totem\Db\Servicio;
use OCA\Totem\Db\ServicioLinks;
use OCA\Totem\Db\ServicioMapper;
use OCA\Totem\Db\Turno;
use OCA\Totem\Db\TurnoMapper;
use OCA\Totem\Domain\Estado;
use OCA\Totem\Service\BoxService;
use OCA\Totem\Service\StatsService;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\Entity;
use OCP\IDBConnection;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Two requests that overlap, against real PostgreSQL. A TurnoMapper subclass plays the other request: when one
 * of this request's mapper calls runs, a hook writes what the competitor wrote in that moment. Each hook fires
 * once, so the reads that follow (the re-check, the box's state) see the database as it is.
 */
final class RacingRequestsTest extends IntegrationTestCase {
	private TurnoMapper $turnos;

	protected function setUp(): void {
		parent::setUp();
		$this->now = $this->momentOf(self::DAY, '12:00');
		$this->turnos = new class(Server::get(IDBConnection::class)) extends TurnoMapper {
			/** @var array<string, \Closure> the competitor's write, by the mapper method it runs inside */
			private array $hooks = [];

			/** The hook gets the parent call and this call's arguments, and answers for it. */
			public function once(string $method, \Closure $hook): void {
				$this->hooks[$method] = $hook;
			}

			public function findActiveForBox(int $boxId): ?Turno {
				return $this->run(__FUNCTION__, fn () => parent::findActiveForBox($boxId), $boxId);
			}

			public function claim(int $id, int $boxId, int $now, Estado $from = Estado::Waiting): bool {
				return $this->run(__FUNCTION__, fn () => parent::claim($id, $boxId, $now, $from), $id, $boxId, $now);
			}

			public function transition(int $id, Estado $from, Estado $to, int $now): bool {
				return $this->run(__FUNCTION__, fn () => parent::transition($id, $from, $to, $now), $id, $from, $to, $now);
			}

			public function countActiveForBox(int $boxId): int {
				return $this->run(__FUNCTION__, fn () => parent::countActiveForBox($boxId), $boxId);
			}

			public function maxSeq(int $servicioId, string $day, bool $preferente): int {
				return $this->run(__FUNCTION__, fn () => parent::maxSeq($servicioId, $day, $preferente), $servicioId, $day, $preferente);
			}

			public function countForDay(int $servicioId, string $day): int {
				return $this->run(__FUNCTION__, fn () => parent::countForDay($servicioId, $day), $servicioId, $day);
			}

			public function insert(Entity $entity): Entity {
				return $this->run(__FUNCTION__, fn () => parent::insert($entity), $entity);
			}

			private function run(string $method, \Closure $parent, mixed ...$args): mixed {
				$hook = $this->hooks[$method] ?? null;
				unset($this->hooks[$method]);

				return $hook === null ? $parent() : $hook($parent, ...$args);
			}
		};
	}

	public function testASecondCallOnTheSameBoxIsGivenBackAndRefused(): void {
		$s = $this->servicio();
		$boxId = $this->box('Box 1', $s);
		$calledElsewhere = $this->waiting($s, false, 1);
		$takenHere = $this->waiting($s, false, 2);
		// the box's other console calls it meanwhile
		$this->turnos->once('findActiveForBox', $this->actsAfterTheRead(fn () => $this->turnos->claim($calledElsewhere->getId(), $boxId, $this->now)));

		$refusal = $this->refusal(fn () => $this->calls($this->turnos)->callNext($boxId));

		$given = $this->turnos->find($takenHere->getId());
		$this->assertSame(Estado::Waiting->value, $given->getEstado(), 'the turno this call took is waiting again');
		$this->assertNull($given->getBoxId());
		$this->assertNull($given->getCalledAt());
		$this->assertSame(0, $this->llamadosOf($takenHere));
		$this->assertSame($calledElsewhere->getId(), $this->turnos->findActiveForBox($boxId)?->getId());
		$this->assertSame('Finaliza la atención del turno actual o marca “No se presentó” antes de llamar otro.', $refusal);
	}

	public function testTwoCallsOnTheSameBoxThatBothGiveTheirTurnoBackChooseAgain(): void {
		$s = $this->servicio();
		$boxId = $this->box('Box 1', $s);
		$calledHere = $this->waiting($s, false, 1);
		$givenBack = $this->waiting($s, false, 2);
		$this->turnos->once('countActiveForBox', $this->claimsAndGivesBack($givenBack, $boxId));

		$state = $this->calls($this->turnos)->callNext($boxId);

		$this->assertSame($calledHere->getId(), $state['current']['id']);
		$this->assertSame(1, $this->turnos->countActiveForBox($boxId));
		$this->assertSame(1, $this->llamadosOf($calledHere));
		$this->assertSame(0, $this->llamadosOf($givenBack));
		$this->assertSame(Estado::Waiting->value, $this->turnos->find($givenBack->getId())->getEstado());
	}

	public function testAnotherBoxWinningTheTurnoStillLetsThisBoxCallTheNext(): void {
		$s = $this->servicio();
		$boxId = $this->box('Box 1', $s);
		$otherId = $this->box('Box 2', $s);
		$this->waiting($s, false, 1);
		$next = $this->waiting($s, false, 2);
		$this->turnos->once('claim', function (\Closure $parent, int $id, int $box, int $now) use ($otherId): bool {
			$this->turnos->claim($id, $otherId, $now); // the other box takes this turno a moment earlier

			return $parent();
		});

		$state = $this->calls($this->turnos)->callNext($boxId);

		$this->assertSame($next->getId(), $state['current']['id']);
		$this->assertSame(1, $this->turnos->countActiveForBox($boxId));
		$this->assertSame(1, $this->turnos->countActiveForBox($otherId));
		$this->assertSame(1, $this->llamadosOf($next));
	}

	public function testACallGivenBackOnItsLastAttemptSaysTheBoxStillHoldsATurno(): void {
		$boxId = $this->box('Box 1', $s = $this->servicio());
		$otherId = $this->box('Box 2', $s);
		$this->waiting($s, false, 1);
		$this->waiting($s, false, 2);
		$givenBack = $this->turnos->find($this->waiting($s, false, 3)->getId());
		$calledElsewhere = $this->waiting($s, false, 4);
		$attempt = 0;
		$hook = function (\Closure $parent, int $id, int $box, int $now) use (&$hook, &$attempt, $boxId, $otherId, $calledElsewhere): bool {
			if (++$attempt < 3) {
				$this->turnos->claim($id, $otherId, $now); // the other box takes this turno a moment earlier
				$this->turnos->once('claim', $hook);
			} else {
				$this->turnos->claim($calledElsewhere->getId(), $boxId, $now); // the box's other console calls the last one
			}

			return $parent();
		};
		$this->turnos->once('claim', $hook);

		$refusal = $this->refusal(fn () => $this->calls($this->turnos)->callNext($boxId));

		$this->assertSame('Finaliza la atención del turno actual o marca “No se presentó” antes de llamar otro.', $refusal);
		$this->assertSame(1, $this->turnos->countActiveForBox($boxId));
		$this->assertSame($calledElsewhere->getId(), $this->turnos->findActiveForBox($boxId)?->getId());
		$this->assertEquals($givenBack, $this->turnos->find($givenBack->getId()), 'the turno this call took waits as before, with no box and no call time');
		$this->assertSame(0, $this->llamadosOf($givenBack));
	}

	public function testASkipThatLosesToNoSePresentoIsRefusedAndTheTurnoStaysClosed(): void {
		$boxId = $this->box('Box 1', $s = $this->servicio());
		$t = $this->waiting($s, false, 1);
		$this->calls()->callNext($boxId);
		// the box's other console closes it meanwhile
		$this->turnos->once('findActiveForBox', $this->actsAfterTheRead(fn () => $this->calls()->absent($boxId)));

		$refusal = $this->refusal(fn () => $this->calls($this->turnos)->skip($boxId, $t->getId()));

		$this->assertSame('El turno ya cambió. Actualiza la pantalla.', $refusal);
		$this->assertSame(Estado::NoShow->value, $this->turnos->find($t->getId())->getEstado());
	}

	public function testACallThatLosesTheNextTurnoToASkipCallsTheOneAfterIt(): void {
		[$boxId, $otherId, $next] = $this->twoBoxesAndTheirNext($s = $this->servicio());
		$after = $this->waiting($s, false, 2);
		$this->skipsTheClaimedTurnoFirst($otherId);

		$state = $this->calls($this->turnos)->callNext($boxId);

		$this->assertSame($after->getId(), $state['current']['id']);
		$this->assertSame([$next->getId()], array_column($state['skipped'], 'id'));
		$this->assertSame([0, 1], [$this->llamadosOf($next), $this->llamadosOf($after)]);
	}

	public function testACallThatLosesTheOnlyTurnoToASkipIsRefused(): void {
		[$boxId, $otherId, $next] = $this->twoBoxesAndTheirNext($this->servicio());
		$this->skipsTheClaimedTurnoFirst($otherId);

		$refusal = $this->refusal(fn () => $this->calls($this->turnos)->callNext($boxId));

		$this->assertSame('No hay turnos en espera.', $refusal);
		$this->assertSame(Estado::Skipped->value, $this->turnos->find($next->getId())->getEstado());
		$this->assertSame(0, $this->llamadosOf($next));
	}

	public function testASkipThatLosesTheNextTurnoToACallIsRefusedAndTheTurnoStaysCalled(): void {
		[$boxId, $otherId, $next] = $this->twoBoxesAndTheirNext($this->servicio());
		$this->turnos->once('transition', function (\Closure $parent) use ($otherId): bool {
			$this->calls()->callNext($otherId); // the other box calls this turno a moment earlier

			return $parent();
		});

		$refusal = $this->refusal(fn () => $this->calls($this->turnos)->skip($boxId, $next->getId()));

		$this->assertSame('El turno ya cambió. Actualiza la pantalla.', $refusal);
		$this->assertSame($next->getId(), $this->turnos->findActiveForBox($otherId)?->getId());
		$this->assertNull($this->turnos->find($next->getId())->getFinishedAt());
	}

	public function testOfTwoBoxesThatCallTheSameSkippedTurnoOneGetsItAndTheOtherHoldsNothing(): void {
		[$boxId, $otherId, $t] = $this->twoBoxesAndTheirNext($this->servicio());
		$this->calls()->skip($boxId, $t->getId());
		$this->turnos->once('claim', function (\Closure $parent) use ($otherId, $t): bool {
			$this->calls()->callSkipped($otherId, $t->getId()); // the other box calls this turno a moment earlier

			return $parent();
		});

		$refusal = $this->refusal(fn () => $this->calls($this->turnos)->callSkipped($boxId, $t->getId()));

		$this->assertSame('Otra ventanilla ya llamó ese turno.', $refusal);
		$this->assertSame($t->getId(), $this->turnos->findActiveForBox($otherId)?->getId());
		$this->assertNull($this->turnos->findActiveForBox($boxId));
		$this->assertSame(1, $this->llamadosOf($t));
	}

	/** @return array<string, array{bool}> */
	public static function skippedBefore(): array {
		return ['skipped after its call' => [true], 'skipped without a call' => [false]];
	}

	#[DataProvider('skippedBefore')]
	public function testASkippedTurnoGivenBackToARacingCallOnItsBoxIsSkippedAsBefore(bool $called): void {
		[$boxId, $before, $s] = $this->boxAndItsSkipped($called);
		$next = $this->waiting($s, false, 2);
		$counted = $this->counted();
		// the box's other console calls the next turno meanwhile
		$this->turnos->once('findActiveForBox', $this->actsAfterTheRead(fn () => $this->calls()->callNext($boxId)));

		$refusal = $this->refusal(fn () => $this->calls($this->turnos)->callSkipped($boxId, $before->getId()));

		$this->assertSame('Finaliza la atención del turno actual o marca “No se presentó” antes de llamar otro.', $refusal);
		$this->assertSame(1, $this->turnos->countActiveForBox($boxId));
		$this->assertSame($next->getId(), $this->turnos->findActiveForBox($boxId)?->getId());
		$this->assertEquals($before, $this->turnos->find($before->getId()));
		$this->assertSame($counted, $this->counted());
	}

	public function testACallByHandAndAnotherOnTheSameBoxThatBothGiveTheirTurnoBackLeaveItWithTheOneCalledByHand(): void {
		[$boxId, $skipped, $s] = $this->boxAndItsSkipped(true);
		$givenBack = $this->waiting($s, false, 2);
		$this->turnos->once('countActiveForBox', $this->claimsAndGivesBack($givenBack, $boxId));

		$state = $this->calls($this->turnos)->callSkipped($boxId, $skipped->getId());

		$this->assertSame($skipped->getId(), $state['current']['id']);
		$this->assertSame(1, $this->turnos->countActiveForBox($boxId));
		$this->assertSame(Estado::Waiting->value, $this->turnos->find($givenBack->getId())->getEstado());
	}

	#[DataProvider('skippedBefore')]
	public function testASkippedTurnoCalledAtABoxDeletedBeforeItsClaimIsSkippedAsBefore(bool $called): void {
		[$boxId, $before] = $this->boxAndItsSkipped($called);
		$this->turnos->once('claim', $this->deletesFirst($boxId));

		$this->assertBoxIsGone(fn () => $this->calls($this->turnos)->callSkipped($boxId, $before->getId()));

		$this->assertEquals($before, $this->turnos->find($before->getId()));
	}

	#[DataProvider('skippedBefore')]
	public function testDeletingABoxWhoseRacingCallTookASkippedTurnoLeavesItSkippedAsBefore(bool $called): void {
		[$boxId, $before] = $this->boxAndItsSkipped($called);
		// the box's console calls it once the guard has read it idle
		$this->turnos->once('findActiveForBox', $this->actsAfterTheRead(fn () => $this->calls()->callSkipped($boxId, $before->getId())));

		$this->boxes()->delete($boxId);

		$this->assertEquals($before, $this->turnos->find($before->getId()));
	}

	public function testAnIssueThatCollidesOnTheSequencePastTheQuotaIsWithdrawn(): void {
		$s = $this->servicio(dailyQuota: 3);
		$this->waiting($s, false, 1);
		$this->waiting($s, false, 2);
		$competitor = null;
		$this->turnos->once('maxSeq', function (\Closure $parent) use ($s, &$competitor): int {
			$max = $parent();
			$competitor = $this->waiting($s, false, $max + 1); // another totem issues the same sequence first

			return $max;
		});

		$refusal = $this->refusal(fn () => $this->issuing($this->turnos)->issue($s->getId(), false));

		$this->assertSame(3, $this->turnos->countForDay($s->getId(), self::DAY));
		$this->assertSame(Estado::Waiting->value, $this->turnos->find($competitor->getId())->getEstado(), 'the competitor keeps its turno');
		$this->assertSame(3, $this->turnos->maxSeq($s->getId(), self::DAY, false), 'the retry left no turno with sequence 4');
		$this->assertSame('Farmacia ya entregó todos los turnos de hoy.', $refusal);
	}

	public function testAnIssueRacingAcrossPreferenteAndGeneralPastTheQuotaIsWithdrawn(): void {
		$s = $this->servicio(dailyQuota: 3);
		$this->waiting($s, false, 1);
		$this->waiting($s, false, 2);
		$this->turnos->once('countForDay', function (\Closure $parent) use ($s): int {
			$issued = $parent();
			$this->waiting($s, true, 1); // a preferente turno issued meanwhile: its own sequence, so nothing collides

			return $issued;
		});

		$refusal = $this->refusal(fn () => $this->issuing($this->turnos)->issue($s->getId(), false));

		$this->assertSame(3, $this->turnos->countForDay($s->getId(), self::DAY));
		$this->assertSame('Farmacia ya entregó todos los turnos de hoy.', $refusal);
	}

	public function testAnIssuePastTheQuotaThatABoxHasAlreadyCalledStands(): void {
		$s = $this->servicio(dailyQuota: 3);
		$this->turnoEnded($s, false, 1, Estado::Completed, self::DAY);
		$this->turnoEnded($s, false, 2, Estado::Completed, self::DAY);
		$boxId = $this->box('Box 1', $s);
		$this->turnos->once('insert', function (\Closure $parent) use ($s, $boxId): Turno {
			$stored = $parent();
			$this->calls($this->turnos)->callNext($boxId); // a box with an empty queue calls the new turno at once
			$this->waiting($s, true, 1); // and a preferente turno is issued before this issue counts again

			return $stored;
		});

		$issued = $this->issuing($this->turnos)->issue($s->getId(), false);

		$this->assertSame('FAR-G-003', $issued['label'], 'the Tótem issues the turno as usual');
		$held = $this->turnos->findActiveForBox($boxId);
		$this->assertSame($issued['id'], $held?->getId(), 'the box keeps the turno it called');
		$this->assertSame(Estado::Called->value, $held->getEstado());
		$this->assertSame(1, $this->llamadosOf($held), 'its llamado still has its turno');
		$this->assertSame(4, $this->turnos->countForDay($s->getId(), self::DAY), 'the servicio ends one over its quota');
	}

	public function testACallOnABoxDeletedBeforeItsClaimGivesTheTurnoBackAndIsNotFound(): void {
		$s = $this->servicio();
		$boxId = $this->box('Box 1', $s);
		$t = $this->waiting($s, false, 1);
		$this->turnos->once('claim', $this->deletesFirst($boxId));

		$this->assertBoxIsGone(fn () => $this->calls($this->turnos)->callNext($boxId));

		$given = $this->turnos->find($t->getId());
		$this->assertSame(Estado::Waiting->value, $given->getEstado(), 'the turno is waiting again for another ventanilla');
		$this->assertNull($given->getBoxId());
		$this->assertNull($given->getCalledAt());
		$this->assertSame(0, $this->llamadosOf($t));
		$this->assertNull($this->turnos->findActiveForBox($boxId));
	}

	public function testDeletingABoxWhoseRacingCallClaimedAfterTheGuardGivesTheTurnoBack(): void {
		$s = $this->servicio();
		$boxId = $this->box('Box 1', $s);
		$t = $this->waiting($s, false, 1);
		// the box's console calls the next turno once the guard has read it idle
		$this->turnos->once('findActiveForBox', $this->actsAfterTheRead(fn () => $this->calls($this->turnos)->callNext($boxId)));

		$this->boxes()->delete($boxId);

		$given = $this->turnos->find($t->getId());
		$this->assertSame(Estado::Waiting->value, $given->getEstado(), 'the turno is waiting again for another ventanilla');
		$this->assertNull($given->getBoxId());
		$this->assertNull($given->getCalledAt());
		$this->assertNull($this->turnos->findActiveForBox($boxId));
	}

	private function boxes(): BoxService {
		return new BoxService(
			Server::get(BoxMapper::class),
			Server::get(ServicioLinks::class),
			Server::get(ServicioMapper::class),
			$this->turnos,
			$this->today(),
		);
	}

	/** @return array{int, Turno, Servicio} a free box, the turno it skipped ten minutes ago, called before that or not, and its servicio */
	private function boxAndItsSkipped(bool $called): array {
		$boxId = $this->box('Box 1', $s = $this->servicio());
		$t = $this->waiting($s, false, 1);
		if ($called) {
			$this->calls()->callNext($boxId);
		}
		$this->now += 60;
		$this->calls()->skip($boxId, $t->getId());
		$this->now += 600;

		return [$boxId, $this->turnos->find($t->getId()), $s];
	}

	/** @return array{emitidos: int, atendidos: int, noShow: int, sinAtender: int} what Estadísticas counts that day */
	private function counted(): array {
		return Server::get(StatsService::class)->board('day', self::DAY)['total']['total'];
	}

	/** The other request acts once this one has read the turno the box holds. */
	private function actsAfterTheRead(\Closure $act): \Closure {
		return function (\Closure $parent) use ($act): ?Turno {
			$held = $parent();
			$act();

			return $held;
		};
	}

	/** The box's other console has claimed the turno before this count and, counting two as well, gives it back. */
	private function claimsAndGivesBack(Turno $t, int $boxId): \Closure {
		return function (\Closure $parent) use ($t, $boxId): int {
			$this->turnos->claim($t->getId(), $boxId, $this->now);
			$held = $parent();
			$this->turnos->release($t->getId(), $boxId);

			return $held;
		};
	}

	/** The admin deletes the box a moment before the claim. */
	private function deletesFirst(int $boxId): \Closure {
		return function (\Closure $parent) use ($boxId): bool {
			$this->boxes()->delete($boxId);

			return $parent();
		};
	}

	/** The console that pressed the button is told its box no longer exists. */
	private function assertBoxIsGone(callable $call): void {
		try {
			$call();
		} catch (DoesNotExistException) {
			$this->addToAssertionCount(1);

			return;
		}

		$this->fail('The call went through.');
	}

	/** @return array{int, int, Turno} two free boxes of the servicio and the turno that is next at both */
	private function twoBoxesAndTheirNext(Servicio $s): array {
		return [$this->box('Box 1', $s), $this->box('Box 2', $s), $this->waiting($s, false, 1)];
	}

	/** The other box skips the turno of the next claim a moment before it. */
	private function skipsTheClaimedTurnoFirst(int $otherId): void {
		$this->turnos->once('claim', function (\Closure $parent, int $id) use ($otherId): bool {
			$this->calls()->skip($otherId, $id);

			return $parent();
		});
	}

	/** A waiting turno issued in sequence order. */
	private function waiting(Servicio $s, bool $preferente, int $seq): Turno {
		return $this->turno($s, $preferente, $seq, 1000 + $seq);
	}
}
