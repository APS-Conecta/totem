# 0006 — Screens adapt to any size and orientation

**Status:** accepted

The screen hardware is unknown. The totem and the display size everything from one unit `--k` (one design pixel, fitted to the container with container-query units) and switch layout on aspect ratio, never on a pixel width. Box and admin are ordinary responsive pages. Name lengths are capped (servicio 28, box 14, prefix 4) because the layouts are sized for them.

**How the cards share the totem's home screen.** One card per unidad, and together they fill the space between the header and the edge. Their number, one to six, decides the layout: upright, one column of equal rows; across, one, two or three in one row, four in two rows of two, five in a row of three and one of two, six in two rows of three. From seven on, pages of six with «Anterior», «Página 1 de 2» and «Siguiente», and each page is laid out by the cards it has. A name is bold and takes the largest size that fits its card, up to the largest size the mock-up (`docs/mockups/redesign.html`) gives that number of cards; it is measured in the browser (`src/totem/fit.js`), because the theme's font is not known here either. Every button is at least 96 design pixels high.

The totem and the display are always light, whatever theme the device or the instance asks for (`templates/light.php`): ADR-0008's «theming and dark mode need no code» is about the staff pages.

**Why.** A fixed 1080×1920 or 1920×1080 design would be wrong on most real screens. The end-to-end audit (`e2e/responsive.spec.js`) proves, at the tested sizes, that no text leaves the screen, that the cards fill it and that each name is the largest that fits.
