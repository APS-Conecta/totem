<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Domain;

use APS\Common\Text;

/** The prefix and the colour the first set-up gives a sector, from its name and from what the other sectores took. */
final class SectorDefaults {
	/** The colours the editor of a unidad offers, in its order (COLORS in src/lib/color.js). */
	public const COLORS = ['#1f5fbf', '#c2306b', '#1b7f4b', '#f2c230', '#0f7480', '#b34700', '#6b3fa0', '#5a6472'];

	/** The colour of a sector whose name starts with this word; those the editor lacks are docs/mockups/redesign.html's. */
	private const NAMED = [
		'azul' => '#1f5fbf',
		'rosado' => '#c2306b',
		'rosada' => '#c2306b',
		'rosa' => '#c2306b',
		'verde' => '#1b7f4b',
		'amarillo' => '#f2c230',
		'amarilla' => '#f2c230',
		'turquesa' => '#0f7480',
		'naranjo' => '#b34700',
		'naranja' => '#b34700',
		'morado' => '#6b3fa0',
		'morada' => '#6b3fa0',
		'gris' => '#5a6472',
		'rojo' => '#c62828',
		'celeste' => '#7cc7ec',
		'lila' => '#8a5cc2',
		'cafe' => '#7a4a2b',
	];

	/**
	 * The first three letters or digits of the name; when taken, the first two and a later one, then the first two and
	 * a number. A name that is a number gets S and the number. Empty when the name has no letter and no digit.
	 *
	 * @param list<string> $taken
	 */
	public static function prefix(string $name, array $taken): string {
		$letters = strtoupper(str_replace('_', '', self::withoutSector($name)));
		$first = substr($letters, 0, 3);
		if (ctype_digit($letters)) {
			$letters = 'S' . $letters;
			$first = substr($letters, 0, 4);
		}
		$candidates = [$first, ...array_map(static fn (string $later): string => substr($letters, 0, 2) . $later, str_split(substr($letters, 3)))];
		foreach ($candidates as $candidate) {
			if (!in_array($candidate, $taken, true)) {
				return $candidate;
			}
		}
		// A prefix has four characters at most, so a longer number leaves room for fewer letters.
		for ($n = 2; in_array($candidate, $taken, true); $n++) {
			$candidate = substr($letters, 0, min(2, 4 - strlen((string)$n))) . $n;
		}

		return $candidate;
	}

	/**
	 * The colour the sector is named after, or the first of the list that the fewest sectores use.
	 *
	 * @param list<string> $used
	 */
	public static function color(string $name, array $used): string {
		$times = array_count_values($used);
		$colors = self::COLORS;
		usort($colors, static fn (string $a, string $b): int => ($times[$a] ?? 0) <=> ($times[$b] ?? 0));

		return self::namedColor($name) ?? $colors[0];
	}

	/** The colour the sector is named after («Sector Verde»), or null. */
	public static function namedColor(string $name): ?string {
		return self::NAMED[explode('_', self::withoutSector($name))[0]] ?? null;
	}

	/** The name's slug without «Sector» in front, unless there is nothing else. */
	private static function withoutSector(string $name): string {
		$slug = Text::slugFor($name);
		$rest = (string)preg_replace('/^sector(_|$)/', '', $slug);

		return $rest === '' ? $slug : $rest;
	}
}
