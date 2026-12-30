<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Domain;

/**
 * Where a turno is in its day. The stored value is the column's value.
 *
 * The path is waiting -> called -> in_service -> completed; a called turno whose
 * patient does not come becomes no_show, and staff may set a waiting or a called
 * one aside: skipped, which a box may call later.
 * Nothing goes back to the queue: a wrong servicio or preferente is not edited, the patient
 * takes a new turno (CONTEXT.md, "No se presentó", "Saltado").
 */
enum Estado: string {
	case Waiting = 'waiting';
	case Called = 'called';
	case InService = 'in_service';
	case Completed = 'completed';
	case NoShow = 'no_show';
	case Skipped = 'skipped';

	public function canBecome(self $next): bool {
		return match ($this) {
			self::Waiting => in_array($next, [self::Called, self::Skipped], true),
			self::Called => in_array($next, [self::InService, self::NoShow, self::Skipped], true),
			self::InService => $next === self::Completed,
			self::Skipped => $next === self::Called,
			self::Completed, self::NoShow => false,
		};
	}
}
