# @wordlex/landing

The marketing site: static Astro, styled with the tokens from `@wordlex/ui`. It has three
pages, `/`, `/privacy` and `/tos`, and no client framework.

With Daily-only play, a visitor who clicks through gets one Game per Track and then waits until
tomorrow. This page has to sell the ritual, not the immediacy.

| Path | What it is |
|---|---|
| `src/pages/` | The pages, plus `robots.txt`, `sitemap.xml`, the icons and the social card |
| `src/pages/opengraph-image.png.ts` | Draws the 1200×630 card during the build |
| `src/legal.ts` | The date each legal page last changed. Change it with the wording. |
| `src/components/` | Astro components. `ThemeToggle` and `Faq` are the only two with a script. |

## Environment

`.env.example` lists every variable. `astro.config.ts` declares them with `astro:env`, so a build
that lacks one fails instead of publishing `localhost` links.

On Vercel, both variables must exist for Production and Preview.

`pnpm dev` passes `--ignore-lock` because Astro otherwise moves its dev server to the background
when an agent starts it, and the server then outlives the terminal.
