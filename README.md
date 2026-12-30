# Totem

Turnos para CESFAM, CECOSF y SAPU: el paciente saca su turno en el tótem, la ventanilla lo llama y la pantalla de sala lo anuncia con voz en español.

[![Estado de CI](https://github.com/APS-Conecta/totem/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/APS-Conecta/totem/actions/workflows/ci.yml)
[![Última versión](https://img.shields.io/github/v/release/APS-Conecta/totem)](https://github.com/APS-Conecta/totem/releases/latest)
[![Licencia AGPL-3.0-or-later](https://img.shields.io/badge/licencia-AGPL--3.0--or--later-blue)](LICENSE)

![Ventanilla de Totem en Nextcloud, desde donde el personal llama el siguiente turno](https://aps-conecta.github.io/documentation/_images/totem.png)

## Qué hace

- **Tótem** (`/apps/totem/totem`, y `/apps/totem/totem/<slug>` por cada tótem configurado; anónimo y táctil): la persona elige la unidad y si es preferente, y el ticket se imprime en la impresora de red que maneja el servidor o desde el navegador.
- **Pantalla de sala** (`/apps/totem/display/<slug>`, anónima): muestra el llamado y los llamados recientes, y lo anuncia con campanillas y una voz en español incluida en el paquete, que funciona sin internet.
- **Atender** (`/apps/totem/box`, con sesión): cada unidad con cuántos turnos esperan, los próximos y sus ventanillas, para elegir la tuya; después, un botón principal que sigue el estado del turno («Llamar siguiente», «Iniciar atención» y «Finalizar atención»); con un turno llamado, «Llamar de nuevo» y «No se presentó»; y «Saltar», que deja el turno llamado, o el siguiente sin llamarlo, en la lista «Saltados» de cada ventanilla que atiende su unidad, donde «Llamar» lo llama cuando la persona vuelve.
- **Estadísticas** (`/apps/totem/estadisticas`) y **Configuración** (`/apps/totem/admin`), con sesión: conteos absolutos de turnos por día, semana o mes, con descarga CSV; y las unidades, las ventanillas, las pantallas y los tótems con sus impresoras.
- No pide ni guarda el RUN ni ningún otro dato de la persona (`docs/adr/0004-no-patient-identification.md`).

## Estructura

```
totem/
├── .github/          CI, publicación de versiones y Dependabot
├── .githooks/        hook pre-commit
├── appinfo/          info.xml (versión y dependencias) y routes.php
├── docs/             ADR, modelo de amenazas, maquetas aprobadas y docs/agents
├── e2e/              pruebas Playwright contra la instancia desechable
├── img/              ícono de la aplicación
├── js/               bundles compilados, que no se versionan, y la voz incluida en js/tts/
├── lib/              servidor en PHP: controladores, mappers, dominio, servicios y migraciones
├── scripts/          tts-assets.mjs, que recrea la voz incluida
├── src/              frontend en Vue de cada superficie y la copia de aps-common en src/aps/
├── templates/        páginas PHP del tótem, de la pantalla de sala y del personal
├── tests/            pruebas unitarias y de integración en PHP
├── vendor/           copia versionada de aps-common en vendor/aps/common/src/
├── AGENTS.md         reglas de trabajo para agentes, en inglés
├── CONTEXT.md        glosario del dominio, en inglés
├── Dockerfile.test   imagen PHP 8.2 de las pruebas unitarias y del estilo
├── Makefile          pruebas, estilo, instancia desechable y voz
├── NOVEDADES.md      novedades de cada versión, en español
├── compose.dev.yaml  instancia desechable: Nextcloud 34, PostgreSQL 18 e impresora simulada
└── LICENSE           AGPL-3.0-or-later
```

## Requisitos

- Nextcloud 34 y PHP 8.2 a 8.5 (`appinfo/info.xml`).
- Para desarrollar: Node.js 20, 22 o 24 (`engines` de `package.json`, que CI lee con `node-version-file`), Docker con Compose y una copia de `aps-common` junto a este repositorio.
- En contenedores: las pruebas unitarias y el estilo de PHP en `php:8.2-cli` con Composer 2 (`Dockerfile.test`); la instancia desechable en `nextcloud:34-apache` y `postgres:18-alpine`, y la impresora simulada en `node:22-alpine` (`compose.dev.yaml`).
- Para la instalación manual: `curl`, `sha256sum` y `signify-openbsd`.

## Instalación

### En la suite

El asistente de instalación de [gestion-aio](https://github.com/APS-Conecta/gestion-aio) ofrece Totem como aplicación opcional, desactivada por omisión; cuando un centro la elige, el instalador la descarga de la versión firmada de este repositorio.

### Instalación manual

En un Nextcloud 34 existente, instalado en `/var/www/nextcloud` y servido por el usuario `www-data`, descargar la última versión firmada, verificar su firma con la clave de aplicaciones de la suite y su suma sha256, y habilitarla:

```
curl -fsSLO https://github.com/APS-Conecta/totem/releases/latest/download/totem.tar.gz
curl -fsSLO https://github.com/APS-Conecta/totem/releases/latest/download/SHA256SUMS
curl -fsSLO https://github.com/APS-Conecta/totem/releases/latest/download/SHA256SUMS.minisig
curl -fsSLO https://raw.githubusercontent.com/APS-Conecta/gestion-aio/main/aps/provisionador/apps.pub
signify-openbsd -V -p apps.pub -m SHA256SUMS -x SHA256SUMS.minisig
sha256sum -c --ignore-missing SHA256SUMS
sudo tar -xzf totem.tar.gz -C /var/www/nextcloud/apps
sudo chown -R www-data:www-data /var/www/nextcloud/apps/totem
sudo -u www-data php /var/www/nextcloud/occ app:enable totem
```

## Inicio rápido de desarrollo

1. Clonar `aps-common` junto a este repositorio: `git clone --depth 1 https://github.com/APS-Conecta/aps-common.git ../aps-common`.
2. Comprobar que las copias de `aps-common` están al día: `make aps-drift`. `make aps-sync` las vuelve a copiar.
3. Instalar las dependencias de JavaScript: `npm ci`.
4. Revisar el estilo de cada lenguaje y correr las pruebas unitarias de PHP en un contenedor: `make test`. `make format` corrige lo que las herramientas de estilo pueden corregir.
5. Revisar el estilo del frontend, correr sus pruebas y compilar los bundles: `npm run lint-js && npm test && npm run build`.
6. Levantar la instancia desechable, Nextcloud 34 con PostgreSQL 18 en `http://localhost:8094` (`admin` / `admin`) y una impresora de tickets simulada: `make instance-up`.
7. Correr la suite de integración contra esa instancia: `make test-integration`.
8. Instalar Chromium para Playwright y correr las pruebas e2e contra la instancia: `npx playwright install --with-deps chromium && make e2e`.
9. Eliminar la instancia y su base de datos: `make instance-clean`.
10. Recrear la voz incluida en `js/tts/`, unos 160 MB, solo para actualizarla: `make tts-assets`.

El CI (`.github/workflows/ci.yml`) corre estas suites en cada pull request, una por job, además de la comprobación de las copias de `aps-common` y de la revisión de estilo compartida de la organización, el job `style`. El flujo `.github/workflows/aps-agent-rules.yml` corre la comprobación compartida de las reglas de agentes de la organización. El flujo `.github/workflows/aps-voice-check.yml` corre la comprobación compartida del «tú» de la organización sobre las rutas que nombra. El flujo `.github/workflows/aps-loading-check.yml` corre la comprobación compartida de las esperas de la organización.

## Publicación de versiones

El flujo `.github/workflows/release.yml` compila los bundles y empaqueta `totem.tar.gz` en cada pull request. Una etiqueta `v*` igual a `v` más la versión de `appinfo/info.xml` publica la versión: dentro del entorno protegido `release`, que exige una revisión, el flujo firma `SHA256SUMS` y publica `totem.tar.gz`, `info.xml`, `SHA256SUMS` y `SHA256SUMS.minisig`. Los bundles de `js/` se compilan al publicar; la voz de `js/tts/` viaja versionada en cada paquete (`docs/adr/0005-bundled-offline-tts.md`).

1. Subir la versión de `appinfo/info.xml` en un pull request que agregue a `NOVEDADES.md` la sección `## <versión> - AAAA-MM-DD` con lo que nota una persona (sin ella, `release.yml` falla), y fusionarlo; `npm version --no-git-tag-version <versión>` lleva la misma versión a `package.json` y `package-lock.json`.
2. Crear la etiqueta desde `main` y subirla; solo una persona administradora de la organización puede crear una etiqueta `v*`:

   ```
   git switch main && git pull --ff-only
   version=$(sed -n 's:.*<version>\(.*\)</version>.*:\1:p' appinfo/info.xml)
   git tag "v$version"
   git push origin "v$version"
   ```

3. Aprobar el despliegue al entorno `release` en la ejecución del flujo «Release» que abre la etiqueta.
4. Comprobar los cuatro archivos de la versión publicada: `gh release view -R APS-Conecta/totem --json tagName,assets -q '.tagName, .assets[].name'`.

## Documentación

- [Página de desarrollo de totem](https://aps-conecta.github.io/documentation/desarrollo/totem.html): propósito, superficies, comandos `occ`, ajustes y rutas.
- [Novedades de totem](https://aps-conecta.github.io/documentation/proyecto/novedades/totem.html): los cambios visibles de cada versión.

## Licencia

AGPL-3.0-or-later ([`LICENSE`](LICENSE)). La postura legal de la distribución que integra Totem está en el [«Aviso legal»](https://aps-conecta.github.io/documentation/aviso.html) del sitio.
