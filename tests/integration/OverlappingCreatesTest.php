<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Db\Pantalla;
use OCA\Totem\Db\PantallaMapper;
use OCA\Totem\Db\Servicio;
use OCA\Totem\Db\ServicioLinks;
use OCA\Totem\Db\ServicioMapper;
use OCA\Totem\Db\Totem;
use OCA\Totem\Db\TotemMapper;
use OCA\Totem\Db\TurnoMapper;
use OCA\Totem\Service\PantallaService;
use OCA\Totem\Service\ServicioService;
use OCA\Totem\Service\TicketPrinting;
use OCA\Totem\Service\TotemService;
use OCP\AppFramework\Db\Entity;
use OCP\DB\Exception as DbException;
use OCP\IDBConnection;
use OCP\Server;

/**
 * Two admin saves that create one name at the same moment, against real PostgreSQL. A mapper subclass plays the
 * other save: right after create()'s findAll() read it stores the competitor's record, so both saves pass the name
 * check and derive the same address, and the unique slug index decides which one is stored.
 */
final class OverlappingCreatesTest extends IntegrationTestCase {
	public function testATotemCreateThatLosesTheAddressIsRefusedWithTheNameSentence(): void {
		$servicio = $this->servicio();
		$service = new TotemService($this->totemsRacedBy(fn () => $this->totem('sala', 'Sala')), Server::get(ServicioLinks::class), Server::get(ServicioMapper::class), Server::get(TicketPrinting::class));

		$this->assertSame('Ya existe un tótem con ese nombre.', $this->refusal(fn () => $service->create(['name' => 'Sala', 'servicioIds' => [$servicio->getId()]])));

		$stored = array_map(static fn (Totem $t): array => [$t->getSlug(), $t->getName()], Server::get(TotemMapper::class)->findAll());
		$this->assertSame([['sala', 'Sala']], $stored);
		$this->assertSame(0, $this->rowCount(ServicioLinks::TOTEM));
	}

	public function testAPantallaCreateThatLosesTheAddressIsRefusedWithTheNameSentence(): void {
		$servicio = $this->servicio();
		$service = new PantallaService($this->pantallasRacedBy(fn () => $this->pantalla('sala', 'Sala')), Server::get(ServicioLinks::class), Server::get(ServicioMapper::class));

		$this->assertSame('Ya existe una pantalla con ese nombre.', $this->refusal(fn () => $service->create(['name' => 'Sala', 'servicioIds' => [$servicio->getId()]])));

		$stored = array_map(static fn (Pantalla $p): array => [$p->getSlug(), $p->getName()], Server::get(PantallaMapper::class)->findAll());
		$this->assertSame([['sala', 'Sala']], $stored);
		$this->assertSame(0, $this->rowCount(ServicioLinks::PANTALLA));
	}

	/**
	 * The other save stores a Servicio of the same name and prefix: what two parallel first world() calls of the
	 * e2e suite do when they read the clock in the same millisecond (#184).
	 */
	public function testAServicioCreateThatLosesTheNameIsRefusedWithTheNameSentence(): void {
		// The TestCase's servicio derives its slug from its prefix, so FARMACIA's row takes the name's address.
		$service = new ServicioService($this->serviciosRacedBy(fn () => $this->servicio('Farmacia', 'FARMACIA')), Server::get(TurnoMapper::class));

		$this->assertSame('Ya existe una unidad con ese nombre.', $this->refusal(fn () => $service->create(['name' => 'Farmacia', 'prefix' => 'FAR', 'color' => '#0b6e69', 'opens' => '00:00', 'closes' => '23:59'])));

		$stored = array_map(static fn (Servicio $s): array => [$s->getSlug(), $s->getName()], Server::get(ServicioMapper::class)->findAll());
		$this->assertSame([['farmacia', 'Farmacia']], $stored);
	}

	public function testAnyOtherDatabaseErrorFromTheInsertLeavesCreateUnchanged(): void {
		// An address longer than its 64-character column: PostgreSQL refuses the insert, and not for a unique index.
		$totems = new class(Server::get(IDBConnection::class)) extends TotemMapper {
			public ?DbException $thrown = null;

			public function insert(Entity $entity): Entity {
				$entity->setSlug(str_repeat('s', 65));
				try {
					return parent::insert($entity);
				} catch (DbException $e) {
					throw $this->thrown = $e;
				}
			}
		};
		$service = new TotemService($totems, Server::get(ServicioLinks::class), Server::get(ServicioMapper::class), Server::get(TicketPrinting::class));

		try {
			$service->create(['name' => 'Sala']);
			$this->fail('The insert was expected to fail.');
		} catch (DbException $e) {
			$this->assertNotSame(DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION, $e->getReason());
			$this->assertSame($totems->thrown, $e);
		}
	}

	public function testAnyOtherDatabaseErrorFromTheInsertLeavesServicioCreateUnchanged(): void {
		// A slug longer than its 64-character column: PostgreSQL refuses the insert, and not for a unique index.
		$servicios = new class(Server::get(IDBConnection::class)) extends ServicioMapper {
			public ?DbException $thrown = null;

			public function insert(Entity $entity): Entity {
				$entity->setSlug(str_repeat('s', 65));
				try {
					return parent::insert($entity);
				} catch (DbException $e) {
					throw $this->thrown = $e;
				}
			}
		};
		$service = new ServicioService($servicios, Server::get(TurnoMapper::class));

		try {
			$service->create(['name' => 'Farmacia', 'prefix' => 'FAR', 'color' => '#0b6e69', 'opens' => '00:00', 'closes' => '23:59']);
			$this->fail('The insert was expected to fail.');
		} catch (DbException $e) {
			$this->assertNotSame(DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION, $e->getReason());
			$this->assertSame($servicios->thrown, $e);
		}
	}

	/** A TotemMapper whose first findAll() runs the competitor right after it reads. */
	private function totemsRacedBy(\Closure $competitor): TotemMapper {
		$totems = new class(Server::get(IDBConnection::class)) extends TotemMapper {
			public ?\Closure $competitor = null;

			public function findAll(): array {
				$all = parent::findAll();
				[$competitor, $this->competitor] = [$this->competitor, null];
				$competitor?->__invoke();

				return $all;
			}
		};
		$totems->competitor = $competitor;

		return $totems;
	}

	/** A PantallaMapper whose first findAll() runs the competitor right after it reads. */
	private function pantallasRacedBy(\Closure $competitor): PantallaMapper {
		$pantallas = new class(Server::get(IDBConnection::class)) extends PantallaMapper {
			public ?\Closure $competitor = null;

			public function findAll(): array {
				$all = parent::findAll();
				[$competitor, $this->competitor] = [$this->competitor, null];
				$competitor?->__invoke();

				return $all;
			}
		};
		$pantallas->competitor = $competitor;

		return $pantallas;
	}

	/** A ServicioMapper whose first findAll() runs the competitor right after it reads. */
	private function serviciosRacedBy(\Closure $competitor): ServicioMapper {
		$servicios = new class(Server::get(IDBConnection::class)) extends ServicioMapper {
			public ?\Closure $competitor = null;

			public function findAll(): array {
				$all = parent::findAll();
				[$competitor, $this->competitor] = [$this->competitor, null];
				$competitor?->__invoke();

				return $all;
			}
		};
		$servicios->competitor = $competitor;

		return $servicios;
	}

	/** @param array{string, string} $link one of ServicioLinks' constants */
	private function rowCount(array $link): int {
		$result = $this->db()->getQueryBuilder()->select('servicio_id')->from($link[0])->executeQuery();
		$count = count($result->fetchAll());
		$result->closeCursor();

		return $count;
	}
}
