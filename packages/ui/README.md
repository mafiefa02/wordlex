# @wordlex/ui

What both apps look like: `@afiefabd/design`, set up once, and what it lacks (ADR 0016). CSS and
plain files, with no components. The rules of the design system are in
`node_modules/@afiefabd/design/DESIGN.md`.

| Import | What it is |
|---|---|
| `@wordlex/ui/globals.css` | Tailwind, the design system, its fonts, the Marks, and `--key` for the on-screen keyboard |
| `@wordlex/ui/theme` | The script that applies a saved theme before first paint |
| `@wordlex/ui/assets/*` | Favicons, the logo mark, and the interface icons (from Lucide, apart from GitHub and LinkedIn) |

`src/styles/fonts.css` is written by `pnpm exec design fonts jakarta`. Do not edit it.

The three Marks (`exact`, `present`, `absent`) in `src/styles/marks.css` are stepped by lightness so
they survive greyscale. Change them with contrast numbers in hand, not by eye.

Dark is the default in both apps: each renders `<html class="dark">`. A choice is saved in a cookie
that both apps can read.

`logo.svg` takes the colour of the text around it. `icon.svg` and `favicon.ico` cannot, so they are
the white mark on green of `apple-touch-icon.png`. `apps/play/public` links to all three.
