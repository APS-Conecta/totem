<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Db;

use OCA\Totem\Domain\Estado;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** @template-extends QBMapper<Turno> */
class TurnoMapper extends QBMapper {
	public function __construct(IDBConnection $db) {
		parent::__construct($db, 'totem_turno', Turno::class);
	}

	/** @throws DoesNotExistException */
	public function find(int $id): Turno {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));

		return $this->findEntity($qb);
	}

	/** The highest sequence issued for this servicio, day and type; 0 when none. */
	public function maxSeq(int $servicioId, string $day, bool $preferente): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->max('seq'))
			->from($this->getTableName())
			->where($qb->expr()->eq('servicio_id', $qb->createNamedParameter($servicioId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('day', $qb->createNamedParameter($day)))
			->andWhere($qb->expr()->eq('preferente', $qb->createNamedParameter($preferente, IQueryBuilder::PARAM_BOOL)));

		return $this->fetchInt($qb);
	}

	/** Every turno issued for the servicio that day, whatever its estado: what the daily quota counts. */
	public function countForDay(int $servicioId, string $day): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*'))
			->from($this->getTableName())
			->where($qb->expr()->eq('servicio_id', $qb->createNamedParameter($servicioId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('day', $qb->createNamedParameter($day)));

		return $this->fetchInt($qb);
	}

	/**
	 * How many turnos each (day, servicio, preferente, estado) holds between two
	 * days, both included, and how many of them were called: the raw material of
	 * the statistics board. Counts only; a turno has nothing else to report.
	 *
	 * @return list<array{day: string, servicio_id: int, preferente: bool, estado: string, n: int, called: int}>
	 */
	public function countsBetween(string $from, string $to): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('day', 'servicio_id', 'preferente', 'estado')
			->selectAlias($qb->func()->count('*'), 'n')
			->selectAlias($qb->func()->count('called_at'), 'called')
			->from($this->getTableName())
			->where($qb->expr()->gte('day', $qb->createNamedParameter($from)))
			->andWhere($qb->expr()->lte('day', $qb->createNamedParameter($to)))
			->groupBy('day', 'servicio_id', 'preferente', 'estado')
			->orderBy('day')
			->addOrderBy('servicio_id')
			->addOrderBy('preferente')
			->addOrderBy('estado');
		$result = $qb->executeQuery();
		$counts = [];
		while ($row = $result->fetch()) {
			$counts[] = [
				'day' => (string)$row['day'],
				'servicio_id' => (int)$row['servicio_id'],
				'preferente' => (bool)$row['preferente'],
				'estado' => (string)$row['estado'],
				'n' => (int)$row['n'],
				'called' => (int)$row['called'],
			];
		}
		$result->closeCursor();

		return $counts;
	}

	/**
	 * How many turnos wait in each servicio that day, by servicio id; a servicio where none waits is left out.
	 *
	 * @return array<int, int>
	 */
	public function waitingByServicio(string $day): array {
		return $this->countByServicio($day, Estado::Waiting);
	}

	/**
	 * The turnos that {@see self::countForDay()} counts, for every servicio at once, by servicio id; a servicio with
	 * none is left out.
	 *
	 * @return array<int, int>
	 */
	public function issuedByServicio(string $day): array {
		return $this->countByServicio($day);
	}

	/** @return array<int, int> that day's turnos by servicio id: those in the estado, or all */
	private function countByServicio(string $day, ?Estado $estado = null): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('servicio_id')
			->selectAlias($qb->func()->count('*'), 'n')
			->from($this->getTableName())
			->where($qb->expr()->eq('day', $qb->createNamedParameter($day)))
			->groupBy('servicio_id');
		if ($estado !== null) {
			$qb->andWhere($qb->expr()->eq('estado', $qb->createNamedParameter($estado->value)));
		}
		$result = $qb->executeQuery();
		$counts = array_map(intval(...), array_column($result->fetchAll(), 'n', 'servicio_id'));
		$result->closeCursor();

		return $counts;
	}

	/** @return Turno[] oldest first */
	public function findWaiting(int $servicioId, string $day): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('servicio_id', $qb->createNamedParameter($servicioId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('day', $qb->createNamedParameter($day)))
			->andWhere($qb->expr()->eq('estado', $qb->createNamedParameter(Estado::Waiting->value)))
			->orderBy('created_at', 'ASC')
			->addOrderBy('id', 'ASC');

		return $this->findEntities($qb);
	}

	/**
	 * That day's skipped turnos of these servicios. When each was skipped is its finished_at.
	 *
	 * @param list<int> $servicioIds
	 * @return Turno[] the one skipped first on top
	 */
	public function findSkipped(array $servicioIds, string $day): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->in('servicio_id', $qb->createNamedParameter($servicioIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->eq('day', $qb->createNamedParameter($day)))
			->andWhere($qb->expr()->eq('estado', $qb->createNamedParameter(Estado::Skipped->value)))
			->orderBy('finished_at', 'ASC')
			->addOrderBy('id', 'ASC');

		return $this->findEntities($qb);
	}

	/**
	 * Take a turno for a box from the estado the caller saw, waiting or skipped. One conditional UPDATE: of two boxes
	 * racing for the same turno exactly one sees an affected row. finished_at, when it was skipped, is emptied.
	 */
	public function claim(int $id, int $boxId, int $now, Estado $from = Estado::Waiting): bool {
		$qb = $this->db->getQueryBuilder();
		$qb->update($this->getTableName())
			->set('estado', $qb->createNamedParameter(Estado::Called->value))
			->set('box_id', $qb->createNamedParameter($boxId, IQueryBuilder::PARAM_INT))
			->set('called_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->set('finished_at', $qb->createNamedParameter(null, IQueryBuilder::PARAM_NULL))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('estado', $qb->createNamedParameter($from->value)));

		return $qb->executeStatement() === 1;
	}

	/**
	 * Take back a turno this request has just issued. One conditional DELETE, like claim(): false when a box has
	 * already called it, and then the turno stands.
	 */
	public function withdraw(int $id): bool {
		$qb = $this->db->getQueryBuilder();
		$qb->delete($this->getTableName())
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('estado', $qb->createNamedParameter(Estado::Waiting->value)));

		return $qb->executeStatement() === 1;
	}

	/** Move a turno from the estado the caller saw to the next one; false when it was not in that estado. */
	public function transition(int $id, Estado $from, Estado $to, int $now): bool {
		$qb = $this->db->getQueryBuilder();
		$qb->update($this->getTableName())
			->set('estado', $qb->createNamedParameter($to->value))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('estado', $qb->createNamedParameter($from->value)));
		if ($to === Estado::InService) {
			$qb->set('served_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT));
		} elseif (in_array($to, [Estado::Completed, Estado::NoShow, Estado::Skipped], true)) {
			$qb->set('finished_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT));
		}

		return $qb->executeStatement() === 1;
	}

	/**
	 * Undo a claim that lost a race (a second call on the box, or the box's delete): the called turno is again as it
	 * was before the claim, or without $before waiting, with no box and no call. Not an Estado transition (nothing
	 * goes back to the queue); false when the turno is not called at this box any more.
	 */
	public function release(int $id, int $boxId, ?Turno $before = null): bool {
		$qb = $this->db->getQueryBuilder();
		$qb->update($this->getTableName())
			->set('estado', $qb->createNamedParameter($before?->getEstado() ?? Estado::Waiting->value))
			->set('box_id', $qb->createNamedParameter($before?->getBoxId(), IQueryBuilder::PARAM_INT))
			->set('called_at', $qb->createNamedParameter($before?->getCalledAt(), IQueryBuilder::PARAM_INT))
			->set('finished_at', $qb->createNamedParameter($before?->getFinishedAt(), IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('box_id', $qb->createNamedParameter($boxId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('estado', $qb->createNamedParameter(Estado::Called->value)));

		return $qb->executeStatement() === 1;
	}

	/** The turno a box is attending: called or in service, whatever its Día. */
	public function findActiveForBox(int $boxId): ?Turno {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName());
		$this->whereActiveForBox($qb, $boxId);
		$qb->orderBy('called_at', 'DESC')
			->setMaxResults(1);

		return $this->findEntities($qb)[0] ?? null;
	}

	/**
	 * The turnos of that day the box has closed (Completed or NoShow), the last one first. The day is the turno's own,
	 * as in the statistics: one that is closed after midnight counts on the day it was issued.
	 *
	 * @return Turno[]
	 */
	public function findClosedByBox(int $boxId, string $day): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')
			->from($this->getTableName())
			->where($qb->expr()->eq('box_id', $qb->createNamedParameter($boxId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('day', $qb->createNamedParameter($day)))
			->andWhere($qb->expr()->in('estado', $qb->createNamedParameter(
				[Estado::Completed->value, Estado::NoShow->value], IQueryBuilder::PARAM_STR_ARRAY,
			)))
			->orderBy('finished_at', 'DESC')
			->addOrderBy('id', 'DESC');

		return $this->findEntities($qb);
	}

	/** How many turnos the box is attending; more than one only while two of its calls race. */
	public function countActiveForBox(int $boxId): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*'))->from($this->getTableName());
		$this->whereActiveForBox($qb, $boxId);

		return $this->fetchInt($qb);
	}

	/**
	 * Whether each of the last turnos called today in this servicio was
	 * preferente, newest first. A turno counts once, at its last call: a box that
	 * calls a skipped one moves called_at, a re-llamado does not.
	 *
	 * @return list<bool>
	 */
	public function lastCalledPreferente(int $servicioId, string $day, int $limit): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('preferente')
			->from($this->getTableName())
			->where($qb->expr()->eq('servicio_id', $qb->createNamedParameter($servicioId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('day', $qb->createNamedParameter($day)))
			->andWhere($qb->expr()->isNotNull('called_at'))
			->orderBy('called_at', 'DESC')
			->addOrderBy('id', 'DESC')
			->setMaxResults($limit);
		$result = $qb->executeQuery();
		$flags = array_map(static fn ($v) => (bool)$v, $result->fetchFirstColumn());
		$result->closeCursor();

		return $flags;
	}

	/** The one value the query selects, as an int; 0 when it is NULL, which MAX gives when no Turno matches. */
	private function fetchInt(IQueryBuilder $qb): int {
		$result = $qb->executeQuery();
		$value = $result->fetchOne();
		$result->closeCursor();

		return (int)$value;
	}

	/** What "the box holds a turno" means, shared by the lookup and the count so they never disagree. */
	private function whereActiveForBox(IQueryBuilder $qb, int $boxId): void {
		$qb->where($qb->expr()->eq('box_id', $qb->createNamedParameter($boxId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('estado', $qb->createNamedParameter(
				[Estado::Called->value, Estado::InService->value], IQueryBuilder::PARAM_STR_ARRAY,
			)));
	}
}
