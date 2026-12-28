<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The kiosk and the display are light on any device (docs/adr/0006-fluid-screens.md). On the base layout Nextcloud's
 * theme follows the device, so a device that asks for dark gets Nextcloud's default theme, the light one, after it. A
 * template adds it because the head's last stylesheet wins, and Nextcloud adds its own once the controller has answered.
 * The body takes the page's colour, not Nextcloud's backdrop, so it is light before the app draws too.
 *
 * The startup screen covers the window, as the app does: Nextcloud keeps a margin and a strip for a footer around it.
 */

use OCP\IConfig;
use OCP\IURLGenerator;
use OCP\Server;
use OCP\Util;

Util::addHeader('link', [
	'rel' => 'stylesheet',
	'media' => 'not (prefers-color-scheme: light)',
	'href' => Server::get(IURLGenerator::class)->linkToRoute('theming.Theming.getThemeStylesheet', [
		'themeId' => 'default',
		'plain' => true,
		// Theming raises it on every change, as Nextcloud's own links carry it: a new colour shows at once.
		'v' => Server::get(IConfig::class)->getAppValue('theming', 'cachebuster', '0'),
	]),
]);
Util::addHeader('style', [], ':root { color-scheme: light; } body { background: var(--color-main-background); } .aps-startup { position: fixed; inset: 0; }');
