<?php
declare(strict_types=1);
/** Mount point for the totem page: it holds aps-common's startup screen until the app replaces it. */
print_unescaped($this->inc('light'));
?>
<div id="totem-totem"><?php print_unescaped(\APS\Common\StartupScreen::html('Totem')); ?></div>
