<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Db\Totem;
use OCA\Totem\Db\TotemMapper;
use OCA\Totem\Db\TurnoMapper;
use OCA\Totem\Service\ServicioService;
use OCA\Totem\Service\TurnoService;
use OCP\IAppConfig;
use OCP\Server;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * Taking a ticket at a totem whose printer is on the network, end to end inside the Nextcloud container:
 * dependency injection, the database, the address check and a real TCP connection to a listener that plays
 * the printer. The container's own private address is a legitimate printer address, loopback is not.
 */
final class IssueAndPrintTest extends IntegrationTestCase {
	/** @var resource|null */
	private $printer;
	private string $address;

	protected function setUp(): void {
		parent::setUp();
		$this->address = (string)gethostbyname((string)gethostname());
	}

	protected function tearDown(): void {
		if (is_resource($this->printer)) {
			fclose($this->printer);
		}
		Server::get(IAppConfig::class)->deleteKey('aps_suite', 'establishment_name');
		parent::tearDown();
	}

	private function listen(int $port): void {
		$this->printer = stream_socket_server("tcp://0.0.0.0:$port", $errorCode, $error);
		$this->assertNotFalse($this->printer, "could not play the printer: $error");
	}

	private function totemWithPrinter(?string $host, int $port): Totem {
		$totem = $this->totem('sala', 'Sala', $host);
		$totem->setPrinterPort($port);

		return Server::get(TotemMapper::class)->update($totem);
	}

	/** What the listener received on its one connection. */
	private function received(): string {
		$client = stream_socket_accept($this->printer, 2);
		$this->assertNotFalse($client);

		return (string)stream_get_contents($client);
	}

	public function testTheTicketReachesThePrinterAndTheStatusSaysSo(): void {
		$this->assertStringStartsNotWith('127.', $this->address, 'the container has no private address of its own');
		$this->listen(9105);
		$servicio = $this->servicio();
		$totem = $this->totemWithPrinter($this->address, 9105);

		$issued = Server::get(TurnoService::class)->issue($servicio->getId(), true, 'sala');

		$this->assertTrue($issued['printed']);
		$bytes = $this->received();
		$this->assertStringContainsString('FAR-P-001', $bytes);
		$this->assertStringContainsString('Farmacia', $bytes);
		$this->assertStringContainsString('ATENCI' . "\xE0" . 'N PREFERENTE', $bytes);
		$this->assertStringEndsWith("\x1D\x56\x42\x03", $bytes);
		$saved = Server::get(TotemMapper::class)->find($totem->getId());
		$this->assertTrue($saved->getPrinterOk());
		$this->assertNotNull($saved->getPrinterCheckedAt());
	}

	/** @return array<string, array{string, string}> a name of 60 characters, and its lines on the paper's 48 columns */
	public static function longNames(): array {
		return [
			'of several words' => ['Atencion Odontologica de Ninos y Adolescentes del Sector Sur', "Atencion Odontologica de Ninos y Adolescentes\ndel Sector Sur\n"],
			'of one word' => [str_repeat('Abcdef', 10), str_repeat('Abcdef', 8) . "\nAbcdefAbcdef\n"],
		];
	}

	#[DataProvider('longNames')]
	public function testTheTicketShowsTheWholeOfALongName(string $name, string $lines): void {
		$this->listen(9104);
		$servicio = Server::get(ServicioService::class)->create(['name' => $name, 'prefix' => 'ODO', 'color' => '#0b6e69', 'opens' => '00:00', 'closes' => '23:59']);
		$this->totemWithPrinter($this->address, 9104);

		$issued = Server::get(TurnoService::class)->issue($servicio['id'], false, 'sala');

		$this->assertTrue($issued['printed']);
		$this->assertStringContainsString("\n" . $lines, $this->received());
	}

	/** @return array<string, array{?string, string}> what the suite's setting holds, null for none, and the name printed */
	public static function establishments(): array {
		return [
			'the short name the suite keeps' => ['CESFAM Ejemplo', 'CESFAM Ejemplo'],
			'an empty setting' => ['', 'Nextcloud'],
			'a blank setting' => [' ', 'Nextcloud'],
			'no setting' => [null, 'Nextcloud'],
		];
	}

	#[DataProvider('establishments')]
	public function testTheTicketNamesTheEstablishmentOfTheSuiteOrElseTheInstance(?string $setting, string $printed): void {
		if ($setting !== null) {
			Server::get(IAppConfig::class)->setValueString('aps_suite', 'establishment_name', $setting);
		}
		$this->listen(9108);
		$servicio = $this->servicio();
		$this->totemWithPrinter($this->address, 9108);

		Server::get(TurnoService::class)->issue($servicio->getId(), false, 'sala');

		$this->assertStringContainsString("$printed\n", $this->received());
	}

	public function testAPrinterThatIsOffNeverStopsTheTurnoAndTheStatusSaysSo(): void {
		$servicio = $this->servicio();
		$totem = $this->totemWithPrinter($this->address, 9106);

		$issued = Server::get(TurnoService::class)->issue($servicio->getId(), false, 'sala');

		$this->assertFalse($issued['printed']);
		$this->assertSame('FAR-G-001', $issued['label']);
		$this->assertSame('waiting', Server::get(TurnoMapper::class)->find($issued['id'])->getEstado());
		$saved = Server::get(TotemMapper::class)->find($totem->getId());
		$this->assertFalse($saved->getPrinterOk());
	}

	public function testALoopbackPrinterIsNeverConnectedTo(): void {
		$this->listen(9107);
		$servicio = $this->servicio();
		$this->totemWithPrinter('127.0.0.1', 9107);

		$issued = Server::get(TurnoService::class)->issue($servicio->getId(), false, 'sala');

		$this->assertFalse($issued['printed']);
		stream_set_blocking($this->printer, false);
		$this->assertFalse(@stream_socket_accept($this->printer, 0), 'the server connected to loopback');
	}
}
