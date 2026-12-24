# @wordlex/ui

Shared CSS and plain files. Both apps take the Mark colours, the theme script and the icons from
here. Only `apps/play` still takes the rest of its tokens from here: `apps/landing` is on
`@afiefabd/design` (ADR 0016).

| Import | What it is |
|---|---|
| `@wordlex/ui/globals.css` | For `apps/play`: Tailwind, the Geist fonts, the colour and type tokens, and the Marks |
| `@wordlex/ui/marks.css` | The colours of the three Marks |
| `@wordlex/ui/theme` | The script that applies a saved theme before first paint |
| `@wordlex/ui/assets/*` | Favicons, the logo mark, and the interface icons (from Lucide, apart from GitHub and LinkedIn) |

The neutrals, the green ramp and the four language hues in `src/styles/globals.css` were
validated for both themes in ADR 0014. Change them with contrast numbers in hand, not by eye.
The three Marks (`exact`, `present`, `absent`) in `src/styles/marks.css` are stepped by lightness so
they survive greyscale.

Dark is the default in both apps: each renders `<html data-theme="dark">`. A choice is saved in
a cookie that both apps can read. The script also sets a `dark` class, which `@afiefabd/design`
reads.

In both CSS files the dark colours are written twice. The two blocks must stay in step.
