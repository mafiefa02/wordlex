# @wordlex/landing

The marketing site: static Astro, with no client framework. It has a page for each language and
word length that people search for, plus `/privacy` and `/tos`. The design system, the
Marks, the icons and the theme script come from `@wordlex/ui`.

With Daily-only play, a visitor who clicks through gets one Game per Track and then waits until
tomorrow. This page has to sell the ritual, not the immediacy.

| Path | What it is |
|---|---|
| `src/pages.ts` | Every page that opens on the game: its address, title, text and questions |
| `src/copy.ts` | The words that all pages of one Locale share. A Locale is a language the site is written in. |
| `src/first-words.json` | The best first words per Track. `scripts/first-words.ts` writes it. |
| `src/structured-data.ts` | What search engines read about each game page, as JSON-LD |
| `src/pages/[...path].astro` | The one template behind every page in `src/pages.ts` |
| `src/pages/` | The legal pages too, plus `robots.txt`, `sitemap.xml`, the icons and the social card |
| `src/pages/opengraph-image.png.ts` | Draws the 1200×630 card during the build |
| `src/legal.ts` | The date each legal page last changed. Change it with the wording. |
| `src/components/` | Astro components. `PlayForm`, `PickerMenu` and `ThemeToggle` have a script. |
| `src/examples.ts` | The words on the example boards. A test keeps the solved ones out of the Answer Pool. |

## The game pages

`PlayForm` is a plain form that opens the game with `?lang=` and `&length=`, so Play works without
JavaScript. Each page is built with every language name and example board in it, and the script only
hides the ones that are not chosen.

To add a page, add an entry to `GAME_PAGES` in `src/pages.ts`. The route, the sitemap, the links
between pages and the `hreflang` links follow from it. Give it the `topic` of the page it translates,
or a new topic. Every topic needs an English page. Write text that no other page has, because Google
treats near-copies as spam.

To add a Locale, add it to `Locale` and `COPY` in `src/copy.ts`, then add its home
page at `/<locale>`.

To add a language to the game, give it a short name in `@wordlex/domain/track` and three words per
length in `src/examples.ts`. Then make its first words. The types and tests fail until all are there.

Make the first words again after `data/words.csv` changes. From the root of the repo:

```sh
node scripts/first-words.ts
```

## Environment

`.env.example` lists every variable. `astro.config.ts` declares them with `astro:env`, so a build
that lacks one fails instead of publishing `localhost` links.

On Vercel, both variables must exist for Production and Preview.

`pnpm dev` passes `--ignore-lock` because Astro otherwise moves its dev server to the background
when an agent starts it, and the server then outlives the terminal.
