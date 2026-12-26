<?php

declare(strict_types=1);

// SPDX-FileCopyrightText: 2026 APS Conecta
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// For the throwaway instance only (make instance-up copies it beside config.php): a request that says so gets
// Nextcloud's `enforce_theme`, as the suite sets it, while the tests that run beside it keep the instance's own theme.
$CONFIG = isset($_SERVER['HTTP_X_ENFORCE_THEME']) ? ['enforce_theme' => $_SERVER['HTTP_X_ENFORCE_THEME']] : [];
