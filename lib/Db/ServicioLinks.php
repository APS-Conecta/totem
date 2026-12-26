<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Db;

use OCP\AppFramework\Db\TTransactional;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * The servicios a box covers, a pantalla shows and a totem offers: three join tables with one
 * shape, so one writer and one order (no foreign keys, by convention). A box's own servicio is the
 * first of its list; it helps the rest.
 */
class ServicioLinks {
	use TTransactional;

	public const BOX = ['totem_box_servicio', 'box_id'];
	public const PANTALLA = ['totem_pantalla_servicio', 'pantalla_id'];
	public const TOTEM = ['totem_totem_servicio', 'totem_id'];

	public function __construct(
		private IDBConnection $db,
	) {
	}

	/**
	 * @param array{string, string} $link one of the constants above
	 * @return list<int> servicio ids, in the order they were stored
	 */
	public function ids(array $link, int $ownerId): array {
		[$table, $column] = $link;
		$qb = $this->db->getQueryBuilder();
		$qb->select('servicio_id')
			->from($table)
			->where($qb->expr()->eq($column, $qb->createNamedParameter($ownerId, IQueryBuilder::PARAM_INT)))
			->orderBy('id', 'ASC');
		$result = $qb->executeQuery();
		$ids = array_map('intval', $result->fetchFirstColumn());
		$result->closeCursor();

		return $ids;
	}

	/** @return array<int, int> each box's own servicio id, by box id */
	public function ownByBox(): array {
		[$table, $column] = self::BOX;
		$qb = $this->db->getQueryBuilder();
		$qb->select($column, 'servicio_id')
			->from($table)
			->orderBy('id', 'ASC');
		$result = $qb->executeQuery();
		$own = [];
		while (($row = $result->fetch()) !== false) {
			$own[(int)$row[$column]] ??= (int)$row['servicio_id'];
		}
		$result->closeCursor();

		return $own;
	}

	/**
	 * Make the owner's links exactly these servicio ids, in one transaction: a reader sees the old set or the new
	 * one, never the empty set the delete leaves before the inserts (for a pantalla or a totem an empty set means
	 * every servicio).
	 *
	 * @param array{string, string} $link
	 * @param list<int> $servicioIds
	 */
	public function replace(array $link, int $ownerId, array $servicioIds): void {
		[$table, $column] = $link;
		$this->atomic(function () use ($table, $column, $ownerId, $servicioIds): void {
			$qb = $this->db->getQueryBuilder();
			$qb->delete($table)
				->where($qb->expr()->eq($column, $qb->createNamedParameter($ownerId, IQueryBuilder::PARAM_INT)))
				->executeStatement();

			foreach (array_unique($servicioIds) as $servicioId) {
				$qb = $this->db->getQueryBuilder();
				$qb->insert($table)
					->values([
						$column => $qb->createNamedParameter($ownerId, IQueryBuilder::PARAM_INT),
						'servicio_id' => $qb->createNamedParameter($servicioId, IQueryBuilder::PARAM_INT),
					])
					->executeStatement();
			}
		}, $this->db);
	}
}
