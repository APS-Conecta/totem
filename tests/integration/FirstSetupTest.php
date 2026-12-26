<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\AppInfo\Application;
use OCA\Totem\Command\FirstSetup as FirstSetupCommand;
use OCA\Totem\Db\ServicioLinks;
use OCA\Totem\Db\ServicioMapper;
use OCA\Totem\Db\TotemMapper;
use OCA\Totem\Service\BoxService;
use OCA\Totem\Service\FirstSetup;
use OCA\Totem\Service\PantallaService;
use OCA\Totem\Service\ServicioService;
use OCA\Totem\Service\TicketPrinting;
use OCA\Totem\Service\TotemService;
use OCP\AppFramework\Db\Entity;
use OCP\IAppConfig;
use OCP\IDBConnection;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\Console\Tester\CommandTester;

/** `occ totem:first-setup`: the starting set of a new centre, created once and only while Tótem is empty. */
final class FirstSetupTest extends IntegrationTestCase {
	private const NOTHING = "Tótem ya tiene configuración o esta orden ya se ejecutó: no se creó nada.\n";

	protected function setUp(): void {
		parent::setUp();
		$this->forgetItRan();
	}

	protected function tearDown(): void {
		$this->forgetItRan();
		parent::tearDown();
	}

	public function testEachSectorIsAUnidadWithItsVentanillaAndThereIsAPantallaAndATotem(): void {
		$this->assertSame("Se creó la configuración inicial. Unidades: 3.\n", $this->firstSetup('Sector Sol', 'Sector Verde', 'Sector 3'));

		$servicios = Server::get(ServicioService::class)->list();
		$ids = array_column($servicios, 'id', 'name');
		$sector = ['opens' => '08:00', 'closes' => '20:00', 'dailyQuota' => null, 'active' => true, 'isSector' => true];
		$this->assertEquals([
			['id' => $ids['Sector 3'], 'name' => 'Sector 3', 'prefix' => 'S3', 'color' => '#c2306b'] + $sector,
			['id' => $ids['Sector Sol'], 'name' => 'Sector Sol', 'prefix' => 'SOL', 'color' => '#1f5fbf'] + $sector,
			['id' => $ids['Sector Verde'], 'name' => 'Sector Verde', 'prefix' => 'VER', 'color' => '#1b7f4b'] + $sector,
		], $servicios);

		$boxes = Server::get(BoxService::class)->list();
		$this->assertSame(array_fill(0, 3, 'Ventanilla 1'), array_column($boxes, 'name'));
		$this->assertEqualsCanonicalizing(array_map(static fn (int $id): array => [$id], array_values($ids)), array_column($boxes, 'servicioIds'));
		$this->assertPantallaAndTotem();
		$this->assertTrue($this->ran());
	}

	public function testWithNoNameThereIsStillAPantallaAndATotem(): void {
		$this->assertSame("Se creó la configuración inicial. Unidades: 0.\n", $this->firstSetup());

		$this->assertSame([], Server::get(ServicioService::class)->list());
		$this->assertPantallaAndTotem();
	}

	public function testAColourThatALaterSectorIsNamedAfterIsNotGivenBeforeIt(): void {
		$this->firstSetup('Sector Sol', 'Sector Luna', 'Sector Azul');

		$this->assertSame(
			['Sector Azul' => '#1f5fbf', 'Sector Luna' => '#1b7f4b', 'Sector Sol' => '#c2306b'],
			array_column(Server::get(ServicioService::class)->list(), 'color', 'name'),
		);
	}

	public function testASectorNamedAfterAColourCountsOnceWhenTheColoursStartAgain(): void {
		$this->firstSetup('Sector Azul', 'Sector Sol', 'Sector Luna', 'Sector Norte', 'Sector Sur', 'Sector Este', 'Sector Oeste', 'Sector Mar', 'Sector Rio');

		$colors = array_column(Server::get(ServicioService::class)->list(), 'color', 'name');
		$this->assertCount(9, $colors);
		$this->assertSame('#1f5fbf', $colors['Sector Rio']);
	}

	public function testASecondRunBringsNothingBack(): void {
		$this->firstSetup('Sector Sol');
		$boxes = Server::get(BoxService::class);
		$boxes->delete($boxes->list()[0]['id']);
		$before = $this->configuration();

		$this->assertSame(self::NOTHING, $this->firstSetup('Sector Sol', 'Sector Luna'));

		$this->assertSame($before, $this->configuration());
	}

	public function testATotemEmptiedByHandAfterTheFirstRunStaysEmpty(): void {
		$this->firstSetup();
		$pantallas = Server::get(PantallaService::class);
		$pantallas->delete($pantallas->list()[0]['id']);
		$totems = Server::get(TotemService::class);
		$totems->delete($totems->list()[0]['id']);

		$this->assertSame(self::NOTHING, $this->firstSetup('Sector Sol'));

		$this->assertSame([[], [], [], []], $this->configuration());
	}

	/** @return array<string, array{callable(self): mixed}> */
	public static function somethingConfigured(): array {
		return [
			'a unidad' => [static fn (self $test) => $test->servicio()],
			'a ventanilla whose unidad is gone' => [static function (self $test): void {
				$servicio = $test->servicio();
				$test->box('Ventanilla 1', $servicio);
				Server::get(ServicioMapper::class)->delete($servicio);
			}],
			'a pantalla' => [static fn (self $test) => $test->pantalla('sala', 'Sala')],
			'a tótem' => [static fn (self $test) => $test->totem('entrada', 'Entrada')],
		];
	}

	/** @param callable(self): mixed $configure */
	#[DataProvider('somethingConfigured')]
	public function testATotemThatHoldsSomethingIsLeftAsItIsAndMarked(callable $configure): void {
		$configure($this);
		$before = $this->configuration();

		$this->assertSame(self::NOTHING, $this->firstSetup('Sector Sol'));

		$this->assertSame($before, $this->configuration());
		$this->assertTrue($this->ran());
	}

	public function testANameTheUnidadRefusesIsLeftOutAndPrintedAndTheRestAreCreated(): void {
		$name = 'Sector ' . str_repeat('ñ', 53);

		$output = $this->firstSetup($name . 'ñ', $name, '  Sector Luna  ', 'sector lúna', '', "Sector\n\x1b[2JSol", "Sector \xff", '<info>★</info>', '★');

		$this->assertSame(
			"Se creó la configuración inicial. Unidades: 3.\n"
			. "No se creó la unidad «{$name}ñ»: El nombre admite hasta 60 caracteres.\n"
			. "No se creó la unidad «sector lúna»: Ya existe una unidad con ese nombre.\n"
			. "No se creó la unidad «»: El nombre no puede quedar vacío.\n"
			. "No se creó la unidad «Sector??[2JSol»: El nombre no admite saltos de línea ni otros caracteres invisibles.\n"
			. "No se creó la unidad «Sector ?»: El nombre no admite saltos de línea ni otros caracteres invisibles.\n"
			. "No se creó la unidad «★»: El prefijo debe tener de 1 a 4 letras o números.\n",
			$output,
		);
		$prefixes = array_column(Server::get(ServicioService::class)->list(), 'prefix', 'name');
		$this->assertEquals([$name => 'NNN', 'Sector Luna' => 'LUN', '<info>★</info>' => 'INF'], $prefixes);
		$this->assertCount(3, Server::get(BoxService::class)->list());
	}

	public function testAFailureHalfWayLeavesNothingBehindAndTheNextRunCreatesTheSet(): void {
		$totems = new class(Server::get(IDBConnection::class)) extends TotemMapper {
			public function insert(Entity $entity): Entity {
				throw new \RuntimeException('The database went away.');
			}
		};
		$service = new TotemService($totems, Server::get(ServicioLinks::class), Server::get(ServicioMapper::class), Server::get(TicketPrinting::class));
		$setup = new FirstSetup(Server::get(ServicioService::class), Server::get(BoxService::class), Server::get(PantallaService::class), $service, Server::get(IAppConfig::class), $this->db());

		try {
			$setup->run(['Sector Sol']);
			$this->fail('The failure was swallowed.');
		} catch (\RuntimeException $e) {
			$this->assertSame('The database went away.', $e->getMessage());
		}

		$this->assertSame([[], [], [], []], $this->configuration());
		$this->assertFalse($this->ran());
		$this->assertSame("Se creó la configuración inicial. Unidades: 1.\n", $this->firstSetup('Sector Sol'));
	}

	/** What the suite's installer runs: a process of its own, with its exit code and the mark it reads afterwards. */
	public function testOccRunsItAndReadsItsMark(): void {
		$this->assertSame([0, ['Se creó la configuración inicial. Unidades: 1.']], $this->occ('totem:first-setup', '--', 'Sector Sol'));
		$this->assertSame([0, [trim(self::NOTHING)]], $this->occ('totem:first-setup', '--', 'Sector Sol'));
		$this->assertSame([0, ['1']], $this->occ('config:app:get', 'totem', 'first_setup'));
		$this->assertSame(['Sector Sol'], array_column(Server::get(ServicioService::class)->list(), 'name'));
	}

	/** The command's output; the test fails when it does not end with 0. */
	private function firstSetup(string ...$names): string {
		$command = new CommandTester(Server::get(FirstSetupCommand::class));
		$this->assertSame(0, $command->execute(['sector' => $names]));

		return $command->getDisplay();
	}

	/** @return array{int, list<string>} the exit code and the lines printed */
	private function occ(string ...$arguments): array {
		exec(implode(' ', array_map('escapeshellarg', [PHP_BINARY, \OC::$SERVERROOT . '/occ', '--no-ansi', ...$arguments])), $lines, $code);

		return [$code, $lines];
	}

	/** @return list<list<array<string, mixed>>> every unidad, ventanilla, pantalla and tótem */
	private function configuration(): array {
		return array_map(static fn (string $service): array => Server::get($service)->list(), [ServicioService::class, BoxService::class, PantallaService::class, TotemService::class]);
	}

	private function assertPantallaAndTotem(): void {
		$pantallas = Server::get(PantallaService::class)->list();
		$this->assertCount(1, $pantallas);
		$this->assertEquals(['id' => $pantallas[0]['id'], 'slug' => 'pantalla_1', 'name' => 'Pantalla 1', 'volume' => 100, 'voice' => 'mujer', 'servicioIds' => []], $pantallas[0]);
		$totems = Server::get(TotemService::class)->list();
		$this->assertCount(1, $totems);
		$this->assertSame(['totem_1', 'Tótem 1', [], null], [$totems[0]['slug'], $totems[0]['name'], $totems[0]['servicioIds'], $totems[0]['printerHost']]);
	}

	private function ran(): bool {
		$config = Server::get(IAppConfig::class);
		$config->clearCache();

		return $config->getValueBool(Application::APP_ID, 'first_setup');
	}

	private function forgetItRan(): void {
		$config = Server::get(IAppConfig::class);
		$config->clearCache();
		$config->deleteKey(Application::APP_ID, 'first_setup');
	}
}
