<?php
declare(strict_types=1);
/** Mount point for the staff page: it holds aps-common's startup screen until the app replaces it. */
?>
<div id="totem-staff"><?php print_unescaped(\APS\Common\StartupScreen::html('Tótem')); ?></div>
