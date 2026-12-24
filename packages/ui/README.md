# @wordlex/ui

The design system, as CSS and plain files. Both apps import it, so there is one palette
rather than one per app (ADR 0016).

| Import | What it is |
|---|---|
| `@wordlex/ui/globals.css` | Tailwind, the Geist fonts, the colour and type tokens |
| `@wordlex/ui/theme` | The script that applies a saved theme before first paint |
| `@wordlex/ui/assets/*` | Favicons, the logo mark, and the interface icons (from Lucide, apart from GitHub and LinkedIn) |

The neutrals, the green ramp and the four language hues in `src/styles/globals.css` were
validated for both themes in ADR 0014. Change them with contrast numbers in hand, not by eye.
The three Marks (`exact`, `present`, `absent`) are stepped by lightness so they survive
greyscale.

Dark is the default in both apps: each renders `<html data-theme="dark">`. A choice is saved in
a cookie that both apps can read.

The dark palette is written twice. The two blocks must stay in step.
