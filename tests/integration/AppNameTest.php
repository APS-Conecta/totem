<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Tests\Integration;

use OCP\App\IAppManager;
use OCP\Server;
use PHPUnit\Framework\TestCase;

/**
 * The name Nextcloud's own list of apps shows. The browser cannot read it here: the settings page needs a writable apps
 * folder or the app store switched off, and this instance has neither.
 */
final class AppNameTest extends TestCase {
	/** @return array<string, array{string}> */
	public static function languages(): array {
		return ['Spanish' => ['es'], 'English' => ['en']];
	}

	/** @dataProvider languages */
	public function testTheListOfAppsSaysTotemWithItsAccent(string $language): void {
		$info = Server::get(IAppManager::class)->getAppInfo('totem', false, $language);

		$this->assertSame('Tótem', $info['name']);
		$this->assertSame('totem', $info['id']);
	}
}
