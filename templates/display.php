<?php
declare(strict_types=1);
/** Mount point for the display page: it holds aps-common's startup screen until the app replaces it. */
print_unescaped($this->inc('light'));
?>
<div id="totem-display"><?php print_unescaped(\APS\Common\StartupScreen::html('Tótem')); ?></div>
