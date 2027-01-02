<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Db\Totem;
use OCA\Totem\Db\TotemMapper;
use OCA\Totem\Domain\PrintableTicket;
use OCA\Totem\Exception\Refused;
use OCA\Totem\Service\PrinterTransport;
use OCA\Totem\Service\TicketPrinter;
use OCA\Totem\Service\TotemService;
use OCP\ICacheFactory;
use OCP\Server;
use Psr\Log\AbstractLogger;

/**
 * A printer named by a host name whose lookup fails: the instance's real cache remembers the failure for that
 * host for 30 seconds, so a DNS server that does not answer makes at most one print per host wait for it.
 * A print that fails after the lookup is logged with the address the name resolved to.
 * The clock, the resolver and the logger are stand-ins; everything else is the container's.
 */
final class PrinterNameLookupTest extends IntegrationTestCase {
	private const NETWORK = 'La impresora debe estar en la red de la clínica (direcciones 10.x, 172.16 a 172.31 o 192.168.x).';
	private const START = 1_792_400_000;

	private int $lookups = 0;
	/** @var \Closure(): (list<string>|false) what the resolver answers */
	private \Closure $answer;
	private string $host;
	/** @var list<array{0: string, 1: array<string, mixed>}> the warnings the printer logged, as [message, context] */
	private array $warnings = [];

	protected function setUp(): void {
		parent::setUp();
		$this->now = self::START;
		$this->answer = fn (): false => false;
		// The cache outlives a test, so each test names a printer host no other test has used.
		$this->host = 'impresora-' . bin2hex(random_bytes(6)) . '.clinica';
	}

	protected function tearDown(): void {
		putenv('THIS_IS_AIO');
		parent::tearDown();
	}

	private function printer(): TicketPrinter {
		$resolve = function (string $host): array|false {
			$this->lookups++;

			return ($this->answer)();
		};

		$warnings = &$this->warnings;
		$logger = new class($warnings) extends AbstractLogger {
			/** @param list<array{0: string, 1: array<string, mixed>}> $warnings */
			public function __construct(
				private array &$warnings,
			) {
			}

			public function log($level, string|\Stringable $message, array $context = []): void {
				if ($level === 'warning') {
					$this->warnings[] = [(string)$message, $context];
				}
			}
		};

		return new TicketPrinter(
			Server::get(PrinterTransport::class),
			Server::get(TotemMapper::class),
			$logger,
			$this->today(),
			Server::get(ICacheFactory::class),
			$resolve,
		);
	}

	private function print(TicketPrinter $printer, Totem $totem): bool {
		return $printer->print($totem, new PrintableTicket('CESFAM Ejemplo', 'FAR-G-001', 'Farmacia', false, '19-10-2026 14:30'));
	}

	/** The container's own address: private, and nothing listens on the default port 9100, so the lookup succeeds and the printer is off. */
	private function ownAddress(): string {
		return (string)gethostbyname((string)gethostname());
	}

	private function savedPrinterOk(Totem $totem): ?bool {
		return Server::get(TotemMapper::class)->find($totem->getId())->getPrinterOk();
	}

	public function testRightAfterAFailedLookupThePrintFailsWithoutAskingTheResolverAgain(): void {
		$printer = $this->printer();
		$totem = $this->totem('sala', 'Sala', $this->host);
		$this->assertFalse($this->print($printer, $totem));
		$this->assertSame(1, $this->lookups);

		$this->now = self::START + 29;
		$this->assertFalse($this->print($printer, $totem));

		$this->assertSame(1, $this->lookups, 'the resolver was asked again within 30 seconds of a failed lookup');
		$this->assertFalse($this->savedPrinterOk($totem));
	}

	public function testThirtySecondsAfterAFailedLookupTheNameIsLookedUpAgainAndASuccessIsNotReused(): void {
		$printer = $this->printer();
		$totem = $this->totem('sala', 'Sala', $this->host);
		$this->assertFalse($this->print($printer, $totem));

		$this->answer = fn (): array => [$this->ownAddress()];
		$this->now = self::START + 30;
		$this->assertFalse($this->print($printer, $totem));
		$this->assertSame(2, $this->lookups);

		$this->now = self::START + 31;
		$this->assertFalse($this->print($printer, $totem));
		$this->assertSame(3, $this->lookups, 'a successful lookup was reused instead of looking the name up again');
	}

	public function testAFailedLookupIsRememberedPerHost(): void {
		$printer = $this->printer();
		$this->assertFalse($this->print($printer, $this->totem('sala', 'Sala', $this->host)));

		$this->assertFalse($this->print($printer, $this->totem('otra', 'Otra', 'otra-' . $this->host)));

		$this->assertSame(2, $this->lookups);
	}

	public function testALookupThatSucceedsClearsTheFailureRememberedForItsHost(): void {
		$printer = $this->printer();
		$sala = $this->totem('sala', 'Sala', $this->host);
		$otra = $this->totem('otra', 'Otra', $this->host);
		// While the resolver answers Sala's lookup, Otra prints at the same host and its lookup fails at START.
		$this->answer = function () use ($printer, $otra): array {
			$this->answer = fn (): false => false;
			$this->assertFalse($this->print($printer, $otra));

			return [$this->ownAddress()];
		};
		$this->assertFalse($this->print($printer, $sala));
		$this->assertSame(2, $this->lookups);

		$this->now = self::START + 1;
		$this->assertFalse($this->print($printer, $sala));

		$this->assertSame(3, $this->lookups, 'a failure remembered before a successful lookup of the same host still blocked the resolver');
	}

	public function testAPrintThatFailsAfterTheLookupLogsTheAddressTheNameResolvedTo(): void {
		$this->answer = fn (): array => [$this->ownAddress()];

		$this->assertFalse($this->print($this->printer(), $this->totem('sala', 'Sala', $this->host)));

		$this->assertSame([['Totem ticket not printed', [
			'totem' => 'sala',
			'host' => $this->host,
			'address' => $this->ownAddress(),
			'port' => 9100,
			'reason' => 'the printer did not answer',
		]]], $this->warnings);
	}

	public function testANameThatResolvesOutsideTheClinicLogsNoAddressAndTheReason(): void {
		$this->answer = fn (): array => ['8.8.8.8'];

		$this->assertFalse($this->print($this->printer(), $this->totem('sala', 'Sala', $this->host)));

		$this->assertSame([['Totem ticket not printed', [
			'totem' => 'sala',
			'host' => $this->host,
			'address' => null,
			'port' => 9100,
			'reason' => self::NETWORK,
		]]], $this->warnings);
	}

	public function testInTheSuiteANameOnTheContainersNetworkIsNotAPrinters(): void {
		putenv('THIS_IS_AIO=true');
		$this->answer = fn (): array => [$this->ownAddress()];

		$this->assertFalse($this->print($this->printer(), $this->totem('sala', 'Sala', $this->host)));

		$this->assertSame([[null, self::NETWORK]], array_map(fn (array $warning): array => [$warning[1]['address'], $warning[1]['reason']], $this->warnings));
	}

	public function testInTheSuiteATotemIsNotSavedWithAnAddressOnTheContainersNetwork(): void {
		putenv('THIS_IS_AIO=true');

		$this->expectExceptionObject(new Refused(self::NETWORK));
		Server::get(TotemService::class)->create(['name' => 'Sala', 'printerHost' => $this->ownAddress()]);
	}

	public function testInTheSuiteATotemKeepsAPrinterOnAnotherPrivateNetwork(): void {
		putenv('THIS_IS_AIO=true');
		// The two ranges differ, so one of them is never the container's.
		$host = str_starts_with($this->ownAddress(), '192.168.') ? '10.20.30.40' : '192.168.1.50';

		$this->assertSame($host, Server::get(TotemService::class)->create(['name' => 'Sala', 'printerHost' => $host])['printerHost']);
	}
}
