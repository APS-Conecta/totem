# Local dev/test for totem.
#
# Two harnesses, on purpose (territorio's shape):
#   `make test`       — units in a bare PHP container, no Nextcloud. Fast, the default.
#   `make instance-*` — a throwaway Nextcloud 34 + PostgreSQL 18 (compose.dev.yaml)
#                       for what the bare container cannot run: mappers, the seed,
#                       occ. NOT the suite's (gestion-aio) stack — none of its .env or data.

IMG := totem-test
APS ?= $(CURDIR)/../aps-common
DOCKER := docker run --rm --memory 1g -v "$(CURDIR)":/app -v "$(APS)":/aps-common -w /app $(IMG)
COMPOSE := docker compose -f compose.dev.yaml
OCC := $(COMPOSE) exec --user www-data nextcloud php occ

.PHONY: test style format build-test-image deps test-integration integration instance-up instance-reload tts-assets instance-occ instance-log instance-down instance-clean e2e clean aps-sync aps-drift

build-test-image:
	docker build -q -f Dockerfile.test -t $(IMG) . >/dev/null

# Vendor lands through the container, so no host PHP is needed.
deps: build-test-image
	$(DOCKER) composer install --no-interaction --no-progress

test: style
	$(DOCKER) vendor/bin/phpunit --configuration phpunit.xml --testdox

# One code style per language (rule 13 of «Estándares de código»): JS and Vue with Nextcloud's ESLint config
# (eslint.config.mjs, on the host: npm ci first), PHP with Nextcloud's coding standard through php-cs-fixer
# (.php-cs-fixer.dist.php) and shell with shellcheck, the last two in the test image. Every check runs before the
# target fails, so one run names every line to change.
STYLE := failed=0; \
	vendor/bin/php-cs-fixer check --diff || failed=1; \
	shellcheck .githooks/pre-commit || failed=1; \
	exit $$failed

style: deps
	failed=0; \
	npm run lint-js || failed=1; \
	$(DOCKER) sh -c '$(STYLE)' || failed=1; \
	exit $$failed

# shellcheck fixes nothing: what it finds is changed by hand.
format: deps
	-npm run lint-js -- --fix
	$(DOCKER) vendor/bin/php-cs-fixer fix

# Round-trip the mappers and the seed against the throwaway instance's real
# PostgreSQL. Needs `make deps` and `make instance-up` first.
test-integration integration:
	$(COMPOSE) exec --user www-data -w /var/www/html/custom_apps/totem nextcloud \
		php vendor/bin/phpunit --configuration phpunit.integration.xml --testdox

# The enable is the point: it runs the migration and the seed's install
# repair step, which is exactly what a clinic's occ app:enable does.
instance-up:
	$(COMPOSE) up -d --wait
	$(OCC) app:enable totem
	# A fresh instance greets its admin with a modal wizard that would cover every e2e page.
	$(OCC) app:disable firstrunwizard || true
	# Every e2e test is the one admin user and every kiosk the one address, so the parallel workers
	# share each endpoint's #[UserRateLimit] / #[AnonRateLimit] budget and a burst of setup answers 429.
	# tests/unit/Controller/SurfaceTest.php asserts the attributes; this throwaway instance ignores them.
	$(OCC) config:system:set ratelimit.protection.enabled --value=false --type=boolean
	# e2e/brand.spec.js asks for the enforced light theme request by request.
	$(COMPOSE) exec --user www-data nextcloud cp custom_apps/totem/e2e/enforce-theme.php config/enforce-theme.config.php
	# Restart AFTER enabling: Nextcloud's web workers cache the route collection
	# and the enabled-app state in APCu (local, one hour), and `occ` runs in the
	# CLI SAPI, which cannot invalidate it. The healthcheck's status.php already
	# warmed the workers, so without this every totem route answers 404 / OCS
	# 998 on a fresh instance while a day-old one is fine — CI's four smoke FAILs
	# of 2026-09-27, reproduced on the dev box: disable, restart, warm, enable → 404;
	# restart → 200. `up --wait` afterwards blocks on the healthcheck again.
	$(COMPOSE) restart nextcloud
	$(COMPOSE) up -d --wait
	@echo "Instance ready at http://localhost:8094 (admin / admin)"

# The bundled voice's runtime and the two Piper models, under js/tts/ (committed, ~160 MB; re-run only to upgrade them;
# Needs `npm ci` first. docs/adr/0005.
tts-assets:
	node scripts/tts-assets.mjs

# Pick up a changed info.xml, route table or migration on a running instance:
# disable + enable runs the migration, and the restart drops the route cache.
instance-reload:
	$(OCC) app:disable totem
	$(OCC) app:enable totem
	$(COMPOSE) restart nextcloud
	$(COMPOSE) up -d --wait

# Run any occ command:  make instance-occ CMD="app:list"
instance-occ:
	$(OCC) $(CMD)

# The instance's nextcloud.log: CI's e2e job prints it when the suite fails, so a red names its exception.
instance-log:
	$(COMPOSE) exec -T nextcloud cat data/nextcloud.log

instance-down:
	$(COMPOSE) down

# Wipe the instance including its database — next instance-up installs from scratch.
instance-clean:
	$(COMPOSE) down -v

# The walking skeleton (e2e/): servicio + box + pantalla -> totem issues -> box
# calls -> display shows it. Against the throwaway instance.
e2e:
	npx playwright test

# Copy the aps-common package into its committed homes: vendor/aps/common/src
# (the subtree the tarball ships), the OC\Hooks\Emitter test stub, and the js
# half under src/aps/ (the committed bundle the browser code imports). The
# sibling checkout must exist beside this repo (org layout).
aps-sync:
	@test -d "$(APS)/src" || { echo "aps-common not found at $(APS) — clone the sibling first"; exit 1; }
	rm -rf vendor/aps/common/src src/aps
	mkdir -p vendor/aps/common tests/stubs/OC/Hooks src/aps
	git -C "$(APS)" archive HEAD src | tar -x -C vendor/aps/common
	cp "$(APS)/stub/OC/Hooks/Emitter.php" tests/stubs/OC/Hooks/Emitter.php
	git -C "$(APS)" archive HEAD js | tar -x -C src/aps --strip-components=1
	rm -f src/aps/*.test.js

# vendor/aps/common/src and src/aps are committed, so they can drift from the
# package the way js/ used to drift from src/ (js/'s bundles are built and
# ignored now; the release workflow packs them — js/tts stays tracked).
# `git status --porcelain` (not
# diff --exit-code) so a rename that deletes one file and adds another is
# seen — the same lesson territorio's js/ CI arm records. CI's PHP job runs
# it before `make test` (.github/workflows/ci.yml).
aps-drift: aps-sync
	@drift="$$(git status --porcelain -- vendor/aps/common/src src/aps tests/stubs/OC/Hooks/Emitter.php)"; \
	if [ -n "$$drift" ]; then \
		printf '%s\n' "$$drift"; \
		echo "::error::aps-common artifacts are behind the package. Run 'make aps-sync' and commit the result."; \
		exit 1; \
	fi

clean:
	docker rmi $(IMG) 2>/dev/null || true