<?php

declare(strict_types=1);

// SPDX-License-Identifier: AGPL-3.0-or-later

namespace OCA\Totem\Controller;

use OCA\Totem\AppInfo\Application;
use OCA\Totem\Service\Establishment;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\AnonRateLimit;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\ContentSecurityPolicy;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\AppFramework\Services\IInitialState;
use OCP\IRequest;
use OCP\Util;

/**
 * The pages: the kiosk and the display (each its own small bundle) and the staff app, one bundle that
 * three addresses open at their own section. A top-level navigation carries no
 * request token, so every page is NoCSRFRequired (NC 34 would answer 412).
 * The kiosk and the display are chromeless (the base layout: scripts but no Nextcloud chrome) and public;
 * the staff app is for any logged-in user and has Nextcloud's own chrome. Thin glue
 * around framework statics, so it is covered by the e2e walking skeleton rather
 * than a unit test (farmacia's PageController is the same).
 */
class PageController extends Controller {
	public function __construct(
		IRequest $request,
		private IInitialState $initialState,
		private Establishment $establishment,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	#[PublicPage]
	#[NoCSRFRequired]
	#[AnonRateLimit(limit: 60, period: 60)]
	public function totem(): TemplateResponse {
		$this->initialState->provideInitialState('establishment', $this->establishment->name());

		return $this->page('totem', TemplateResponse::RENDER_AS_BASE);
	}

	/** A totem with its own address: its unidades and its printer. `/totem` stays the default kiosk. */
	#[PublicPage]
	#[NoCSRFRequired]
	#[AnonRateLimit(limit: 60, period: 60)]
	public function kiosk(string $slug): TemplateResponse {
		$this->initialState->provideInitialState('slug', $slug);

		return $this->totem();
	}

	#[PublicPage]
	#[NoCSRFRequired]
	#[AnonRateLimit(limit: 60, period: 60)]
	public function display(string $slug): TemplateResponse {
		$this->initialState->provideInitialState('slug', $slug);
		$this->initialState->provideInitialState('establishment', $this->establishment->name());

		return $this->withVoice($this->page('display', TemplateResponse::RENDER_AS_BASE));
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function box(): TemplateResponse {
		return $this->staff('box');
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function stats(): TemplateResponse {
		return $this->staff('estadisticas');
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function admin(): TemplateResponse {
		return $this->staff('servicios');
	}

	/** The one staff app, opened at `$section`. "Probar aviso" plays the voice, so it needs the worker; the small views of the kiosks and the displays carry the centre's name. */
	private function staff(string $section): TemplateResponse {
		$this->initialState->provideInitialState('section', $section);
		$this->initialState->provideInitialState('establishment', $this->establishment->name());

		return $this->withVoice($this->page('staff'));
	}

	/**
	 * The bundled voice runs in a Web Worker served by this app (docs/adr/0005). Nextcloud's default
	 * policy has no worker-src, which falls back to script-src (nonces only) and blocks it.
	 */
	private function withVoice(TemplateResponse $response): TemplateResponse {
		$policy = new ContentSecurityPolicy();
		$policy->addAllowedWorkerSrcDomain("'self'");
		$response->setContentSecurityPolicy($policy);

		return $response;
	}

	private function page(string $name, string $renderAs = TemplateResponse::RENDER_AS_USER): TemplateResponse {
		Util::addScript(Application::APP_ID, Application::APP_ID . '-' . $name);

		return new TemplateResponse(Application::APP_ID, $name, [], $renderAs);
	}
}
