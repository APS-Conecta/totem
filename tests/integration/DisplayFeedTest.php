<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Controller\DisplayController;
use OCA\Totem\Db\BoxMapper;
use OCA\Totem\Db\ServicioLinks;
use OCA\Totem\Service\BoxService;
use OCP\AppFramework\Db\Entity;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use OCP\IRequest;
use OCP\Server;

/**
 * The public answer a Pantalla polls, against real PostgreSQL. Every key it
 * sends is in FIELDS, and the threat model names each one, so a new field
 * fails here until someone adds it to the threat model on purpose.
 */
final class DisplayFeedTest extends IntegrationTestCase {
	private const FIELDS = [
		'answer' => ['pantalla', 'day', 'llamados', 'cursor'],
		'pantalla' => ['name', 'volume', 'voice'],
		'llamado' => ['id', 'label', 'spoken', 'servicio', 'color', 'preferente', 'box', 'boxServicio', 'calledAt'],
	];

	public function testNoPersonalDataIsEverInTheFeed(): void {
		$this->now = $this->momentOf(self::DAY, '10:00');
		$farmacia = $this->servicio();
		$boxId = Server::get(BoxService::class)->create(['name' => 'Box 1', 'servicioIds' => [$farmacia->getId()]])['id'];
		Server::get(ServicioLinks::class)->replace(ServicioLinks::PANTALLA, (int)$this->pantalla('sala', 'Sala')->getId(), [(int)$farmacia->getId()]);
		$this->turno($farmacia, false, 40, $this->now);
		$this->calls()->callNext($boxId);

		$answer = (new DisplayController(Server::get(IRequest::class), $this->feed()))->feed('sala')->getData();

		$this->assertSame(self::FIELDS['answer'], array_keys($answer));
		$this->assertSame(self::FIELDS['pantalla'], array_keys($answer['pantalla']));
		$this->assertCount(1, $answer['llamados']);
		$this->assertSame(self::FIELDS['llamado'], array_keys($answer['llamados'][0]));
	}

	public function testAnAnswerReadsTheBoxTableOnceForAllItsLlamados(): void {
		$this->now = $this->momentOf(self::DAY, '10:00');
		$farmacia = $this->servicio();
		$boxes = Server::get(BoxService::class);
		$box1 = $boxes->create(['name' => 'Box 1', 'servicioIds' => [$farmacia->getId()]])['id'];
		$box2 = $boxes->create(['name' => 'Box 2', 'servicioIds' => [$farmacia->getId()]])['id'];
		Server::get(ServicioLinks::class)->replace(ServicioLinks::PANTALLA, (int)$this->pantalla('sala', 'Sala')->getId(), [(int)$farmacia->getId()]);
		foreach ([1, 2, 3] as $seq) {
			$this->turno($farmacia, false, $seq, $this->now);
		}
		$this->calls()->callNext($box1);
		$this->calls()->start($box1);
		$this->calls()->finish($box1);
		$this->calls()->callNext($box1);
		$this->calls()->callNext($box2);
		$reads = $this->boxReadsCounted();

		$answer = $this->feed($reads)->since('sala', 0);

		$this->assertSame(['Box 1', 'Box 1', 'Box 2'], array_column($answer['llamados'], 'box'));
		$this->assertSame(1, $reads->count);
	}

	public function testACallForAServicioTheBoxHelpsNamesTheBoxsOwnServicio(): void {
		$this->now = $this->momentOf(self::DAY, '10:00');
		$sol = $this->servicio('Sector Sol', 'SOL');
		$luna = $this->servicio('Sector Luna', 'LUN');
		$boxes = Server::get(BoxService::class);
		$ofSol = $boxes->create(['name' => 'Ventanilla 1', 'servicioIds' => [$sol->getId()]])['id'];
		$ofLuna = $boxes->create(['name' => 'Ventanilla 1', 'servicioIds' => [$luna->getId(), $sol->getId()]])['id'];
		$this->pantalla('sala', 'Sala');
		$this->turno($sol, false, 14, $this->now - 3);
		$this->turno($sol, false, 15, $this->now - 2);
		$this->turno($luna, false, 7, $this->now - 1);
		$this->calls()->callNext($ofSol);
		$this->calls()->callNext($ofLuna);
		$this->calls()->absent($ofLuna);
		$this->calls()->callNext($ofLuna);

		$llamados = $this->feed()->since('sala', 0)['llamados'];

		$this->assertSame([
			'Sector Sol, general 14. Dirígete a ventanilla 1.',
			'Sector Sol, general 15. Dirígete a ventanilla 1 de Sector Luna.',
			'Sector Luna, general 7. Dirígete a ventanilla 1.',
		], array_column($llamados, 'spoken'));
		$this->assertSame([null, 'Sector Luna', null], array_column($llamados, 'boxServicio'));
	}

	public function testAnAnswerWithNoLlamadosReadsNoBox(): void {
		$this->now = $this->momentOf(self::DAY, '10:00');
		Server::get(BoxService::class)->create(['name' => 'Box 1', 'servicioIds' => [$this->servicio()->getId()]]);
		$this->pantalla('sala', 'Sala');
		$reads = $this->boxReadsCounted();

		$answer = $this->feed($reads)->since('sala', 0);

		$this->assertSame([], $answer['llamados']);
		$this->assertSame(0, $reads->count);
	}

	public function testALlamadoOfADeletedBoxStillShowsWithAGenericName(): void {
		$this->now = $this->momentOf(self::DAY, '10:00');
		$farmacia = $this->servicio();
		$boxes = Server::get(BoxService::class);
		$box1 = $boxes->create(['name' => 'Box 1', 'servicioIds' => [$farmacia->getId()]])['id'];
		$boxes->create(['name' => 'Box 2', 'servicioIds' => [$farmacia->getId()]]);
		$boxes->create(['name' => 'Box 3', 'servicioIds' => [$farmacia->getId()]]);
		Server::get(ServicioLinks::class)->replace(ServicioLinks::PANTALLA, (int)$this->pantalla('sala', 'Sala')->getId(), [(int)$farmacia->getId()]);
		$this->turno($farmacia, false, 1, $this->now);
		$this->calls()->callNext($box1);
		$this->calls()->start($box1);
		$this->calls()->finish($box1);
		$boxes->delete($box1);

		$llamado = $this->feed()->since('sala', 0)['llamados'][0];

		$this->assertSame('Ventanilla', $llamado['box']);
		$this->assertNull($llamado['boxServicio']);
		$this->assertStringEndsWith('Dirígete a Ventanilla.', $llamado['spoken']);
	}

	public function testTheThreatModelNamesEveryFieldTheFeedSends(): void {
		$threatModel = (string)file_get_contents(__DIR__ . '/../../docs/threat-model.md');
		$this->assertSame(1, preg_match('/^- The display feed .*$/m', $threatModel, $bullet), 'the threat model has a display feed bullet');

		foreach (array_merge(...array_values(self::FIELDS)) as $key) {
			$this->assertStringContainsString("`$key`", $bullet[0]);
		}
	}

	/** The instance's BoxMapper, counting every read it makes of the Box table. */
	private function boxReadsCounted(): BoxMapper {
		return new class(Server::get(IDBConnection::class)) extends BoxMapper {
			public int $count = 0;

			protected function findEntities(IQueryBuilder $query): array {
				$this->count++;

				return parent::findEntities($query);
			}

			protected function findEntity(IQueryBuilder $query): Entity {
				$this->count++;

				return parent::findEntity($query);
			}
		};
	}
}
