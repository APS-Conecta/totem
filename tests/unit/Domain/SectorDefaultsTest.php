<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Unit\Domain;

use OCA\Totem\Domain\SectorDefaults;
use OCA\Totem\Exception\Refused;
use OCA\Totem\Service\Fields;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class SectorDefaultsTest extends TestCase {
	/** @return array<string, array{list<string>, list<string>}> names in order, and the prefix each one gets */
	public static function prefixes(): array {
		return [
			'the first three letters' => [['Sector Sol', 'Sector Luna', 'Sector Cordillera'], ['SOL', 'LUN', 'COR']],
			'without «Sector» in front' => [['Sol'], ['SOL']],
			'taken: the first two and a later letter' => [['Sector Norte', 'Sector Norponiente'], ['NOR', 'NOP']],
			'taken: the later letters in order' => [['Sector Norte', 'Sector Norponiente', 'Sector Norponiente Alto'], ['NOR', 'NOP', 'NOO']],
			'taken and no later letter: a digit' => [['Sector Sol', 'Sol', 'SECTOR: Sol'], ['SOL', 'SO2', 'SO3']],
			'numbered' => [['Sector 1', 'Sector 2', 'Sector 3', 'Sector 10'], ['S1', 'S2', 'S3', 'S10']],
			'only digits' => [['3'], ['S3']],
			'only digits, taken' => [['Sector 3', '3'], ['S3', 'S32']],
			'more digits than a prefix holds' => [['Sector 2027'], ['S202']],
			'a number and a word' => [['Sector 3 Norte'], ['3NO']],
			'one letter' => [['Sector A', 'A'], ['A', 'A2']],
			'two letters' => [['Sector Ñu', 'Ñu'], ['NU', 'NU2']],
			'accents and ñ' => [['Sector Ñuñoa', 'Sector Águila', 'Sector Pingüino'], ['NUN', 'AGU', 'PIN']],
			'spaces and signs are not letters' => [['Sector  O\'Higgins', 'Sector - El Sol'], ['OHI', 'ELS']],
			'a word that only starts like «Sector»' => [['Sectorial Norte'], ['SEC']],
			'nothing but «Sector»' => [['Sector'], ['SEC']],
			'no letter and no digit' => [['★'], ['']],
		];
	}

	/**
	 * @param list<string> $names
	 * @param list<string> $expected
	 */
	#[DataProvider('prefixes')]
	public function testThePrefixComesFromTheNameAndIsFree(array $names, array $expected): void {
		$this->assertSame($expected, self::prefixesOf($names));
	}

	/** @return array<string, array{list<string>}> */
	public static function manyNames(): array {
		return [
			'forty that share their first three letters' => [array_map(static fn (int $n): string => "Sector Norte $n", range(1, 40))],
			'forty with no later letter to take' => [array_fill(0, 40, 'Sector Sol')],
			'a hundred and twenty with no later letter to take' => [array_fill(0, 120, 'Sector Sol')],
			'forty numbered' => [array_map(static fn (int $n): string => "Sector $n", range(1, 40))],
		];
	}

	/** @param list<string> $names */
	#[DataProvider('manyNames')]
	public function testManyNamesGetAsManyPrefixesTheUnidadAccepts(array $names): void {
		$prefixes = self::prefixesOf($names);

		$this->assertCount(count($names), array_unique($prefixes));
		$this->assertSame($prefixes, array_map(Fields::prefix(...), $prefixes));
	}

	public function testANameWithNoLetterGetsAPrefixTheUnidadRefuses(): void {
		$this->expectException(Refused::class);
		Fields::prefix(SectorDefaults::prefix('★', []));
	}

	public function testTheListOfColoursIsTheEditors(): void {
		preg_match('/export const COLORS = \[(.*?)\n\]/s', (string)file_get_contents(__DIR__ . '/../../../src/lib/color.js'), $list);
		preg_match_all('/hex: \'(#[0-9a-f]{6})\'/', $list[1], $hexes);

		$this->assertCount(8, $hexes[1]);
		$this->assertSame($hexes[1], SectorDefaults::COLORS);
	}

	/** @return array<string, array{string, string}> */
	public static function namedAfterAColour(): array {
		return [
			'verde' => ['Sector Verde', '#1b7f4b'],
			'azul, without «Sector»' => ['AZUL', '#1f5fbf'],
			'amarillo' => ['Sector Amarillo', '#f2c230'],
			'amarilla' => ['Sector Amarilla', '#f2c230'],
			'naranjo' => ['Sector Naranjo', '#b34700'],
			'naranja' => ['Sector Naranja', '#b34700'],
			'morado' => ['Sector Morado', '#6b3fa0'],
			'morada' => ['Sector Morada', '#6b3fa0'],
			'rosado' => ['Sector Rosado', '#c2306b'],
			'rosada' => ['Sector Rosada', '#c2306b'],
			'rosa' => ['Sector Rosa', '#c2306b'],
			'turquesa' => ['Sector Turquesa', '#0f7480'],
			'gris' => ['Sector Gris', '#5a6472'],
			'rojo' => ['Sector Rojo', '#c62828'],
			'celeste' => ['Sector Celeste', '#7cc7ec'],
			'lila' => ['Sector Lila', '#8a5cc2'],
			'café' => ['Sector Café', '#7a4a2b'],
			'a colour and more' => ['Sector Verde 2', '#1b7f4b'],
		];
	}

	#[DataProvider('namedAfterAColour')]
	public function testASectorNamedAfterAColourTakesItEvenWhenUsed(string $name, string $color): void {
		$this->assertSame($color, SectorDefaults::namedColor($name));
		$this->assertSame($color, SectorDefaults::color($name, [$color]));
	}

	public function testANameThatOnlyStartsLikeAColourIsNotNamedAfterIt(): void {
		$this->assertNull(SectorDefaults::namedColor('Sector Verdejo'));
		$this->assertNull(SectorDefaults::namedColor('Sector 3'));
		$this->assertNull(SectorDefaults::namedColor('★'));
	}

	public function testTheOthersTakeTheNextFreeColourOfTheList(): void {
		$this->assertSame('#1f5fbf', SectorDefaults::color('Sector Sol', []));
		$this->assertSame('#1b7f4b', SectorDefaults::color('Sector Sol', ['#1f5fbf', '#c2306b']));
		$this->assertSame('#c2306b', SectorDefaults::color('Sector Sol', ['#1f5fbf', '#1b7f4b']));
	}

	public function testFortyNamesShareTheEightColoursEvenly(): void {
		$used = [];
		for ($n = 1; $n <= 40; $n++) {
			$used[] = SectorDefaults::color("Sector $n", $used);
		}

		$this->assertSame(array_fill_keys(SectorDefaults::COLORS, 5), array_count_values($used));
	}

	/**
	 * @param list<string> $names
	 * @return list<string> the prefix each one gets after the ones before it
	 */
	private static function prefixesOf(array $names): array {
		$taken = [];
		foreach ($names as $name) {
			$taken[] = SectorDefaults::prefix($name, $taken);
		}

		return $taken;
	}
}
