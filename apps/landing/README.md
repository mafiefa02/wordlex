# @wordlex/landing

The marketing site: static Astro, built on the `@afiefabd/design` design system. It has three
pages, `/`, `/privacy` and `/tos`, and no client framework. The Mark colours, the icons and the
theme script come from `@wordlex/ui`.

With Daily-only play, a visitor who clicks through gets one Game per Track and then waits until
tomorrow. This page has to sell the ritual, not the immediacy.

| Path | What it is |
|---|---|
| `src/pages/` | The pages, plus `robots.txt`, `sitemap.xml`, the icons and the social card |
| `src/pages/opengraph-image.png.ts` | Draws the 1200×630 card during the build |
| `src/legal.ts` | The date each legal page last changed. Change it with the wording. |
| `src/components/` | Astro components. `PlayForm`, `PickerMenu` and `ThemeToggle` have a script. |
| `src/examples.ts` | The words on the example boards. A test keeps the solved ones out of the Answer Pool. |
| `src/styles/fonts.css` | Written by `pnpm exec design fonts jakarta`. Do not edit it. |

## The home page

`PlayForm` is a plain form that opens the game with `?lang=` and `&length=`, so Play works without
JavaScript. The page is built with every language name and example board in it, and the script only
hides the ones that are not chosen.

To add a language, give it a short name in `@wordlex/domain/track` and three words per length in
`src/examples.ts`. The types and tests fail until both are there.

## Environment

`.env.example` lists every variable. `astro.config.ts` declares them with `astro:env`, so a build
that lacks one fails instead of publishing `localhost` links.

On Vercel, both variables must exist for Production and Preview.

`pnpm dev` passes `--ignore-lock` because Astro otherwise moves its dev server to the background
when an agent starts it, and the server then outlives the terminal.
