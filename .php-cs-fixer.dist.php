<?php

declare(strict_types=1);

// Nextcloud's coding standard, as its README sets it up (rule 13 of «Estándares de código»).
require_once './vendor/autoload.php';

use Nextcloud\CodingStandard\Config;

$config = new Config();
$config
	->getFinder()
	->ignoreVCSIgnored(true)
	->notPath('build')
	->notPath('l10n')
	->notPath('src')
	// aps-common's synced copy of OC\Hooks\Emitter: make aps-sync writes it and make aps-drift compares it.
	->notPath('tests/stubs')
	->notPath('vendor')
	->in(__DIR__);
return $config;
