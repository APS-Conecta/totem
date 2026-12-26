<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCA\Totem\Service\ServicioService;
use OCP\Server;

/** A servicio's name has up to 60 characters: a sector's full name in the suite's installer. */
final class ServicioNameTest extends IntegrationTestCase {
	private const TOO_LONG = 'El nombre admite hasta 60 caracteres.';

	private ServicioService $service;

	protected function setUp(): void {
		parent::setUp();
		$this->service = Server::get(ServicioService::class);
	}

	public function testANameOf60CharactersIsSavedAndOneOf61IsRefused(): void {
		$name = 'Atención Odontológica de Niños y Adolescentes del Sector Sur';
		$this->assertSame(60, mb_strlen($name));

		$this->assertSame(self::TOO_LONG, $this->refusal(fn () => $this->service->create($this->data($name . 's'))));
		$this->assertSame([], $this->service->list());

		$this->service->create($this->data($name));
		$this->assertSame([$name], array_column($this->service->list(), 'name'));
	}

	public function testRenamingTakes60CharactersAndRefuses61(): void {
		$id = $this->service->create($this->data('Farmacia'))['id'];
		$name = str_repeat('ñ', 60);

		$this->service->update($id, $this->data($name));
		$this->assertSame(self::TOO_LONG, $this->refusal(fn () => $this->service->update($id, $this->data($name . 'ñ'))));

		$this->assertSame([$name], array_column($this->service->list(), 'name'));
	}

	/** @return array<string, string> the form of a servicio with this name */
	private function data(string $name): array {
		return ['name' => $name, 'prefix' => 'ODO', 'color' => '#0b6e69', 'opens' => '08:00', 'closes' => '17:00'];
	}
}
