<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Command;

use OCA\Totem\Service\FirstSetup as Setup;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;

/** `occ totem:first-setup [<sector>...]`: the starting set of a new centre. The suite's installer runs it, so the help is its contract. */
class FirstSetup extends Command {
	public function __construct(
		private Setup $setup,
	) {
		parent::__construct();
	}

	protected function configure(): void {
		$this->setName('totem:first-setup')
			->setDescription('Crea la configuración inicial de un centro nuevo: una unidad por sector, «Pantalla 1» y «Tótem 1»')
			->addArgument('sector', InputArgument::OPTIONAL | InputArgument::IS_ARRAY, 'Nombre completo de cada sector, como «Sector Sol»')
			->setHelp(<<<'HELP'
				Crea una unidad por sector, cada una con «Ventanilla 1», además de «Pantalla 1» y «Tótem 1», que se crean también sin ningún sector.
				Se ejecuta una sola vez y solo si Tótem no tiene unidades, ventanillas, pantallas ni tótems. Si no, no crea nada.
				Escribe -- antes de los nombres, por si alguno empieza con un guion:

				  <info>occ totem:first-setup -- "Sector Sol" "Sector Luna"</info>

				Salida, una línea por aviso:
				  Se creó la configuración inicial. Unidades: <cantidad>.
				  No se creó la unidad «<nombre>»: <motivo>
				  Tótem ya tiene configuración o esta orden ya se ejecutó: no se creó nada.

				Un nombre que las reglas de una unidad no admiten (más de 60 caracteres, repetido) se deja fuera y las demás unidades se crean.

				Código de salida:
				  0      terminó, también si no creó nada o dejó nombres fuera; «occ config:app:get totem first_setup» responde 1
				  otro   falló y no quedó nada a medias: se puede repetir
				HELP);
	}

	protected function execute(InputInterface $input, OutputInterface $output): int {
		$done = $this->setup->run($input->getArgument('sector'));
		if ($done === null) {
			$output->writeln('Tótem ya tiene configuración o esta orden ya se ejecutó: no se creó nada.');
			return self::SUCCESS;
		}
		$output->writeln("Se creó la configuración inicial. Unidades: {$done['created']}.");
		foreach ($done['leftOut'] as [$name, $refusal]) {
			// Raw and without control characters: a name typed by a person can neither format the line nor break it.
			$output->writeln(sprintf('No se creó la unidad «%s»: %s', preg_replace('/\p{Cc}/u', '?', mb_scrub($name)), $refusal), OutputInterface::OUTPUT_RAW);
		}

		return self::SUCCESS;
	}
}
