# @wordlex/landing

The marketing site: static Astro, styled with the tokens from `@wordlex/ui`. Today it is one
placeholder page.

`.env.example` lists every variable. `astro.config.ts` declares them with `astro:env`, so a build
that lacks one fails instead of publishing `localhost` links.

`pnpm dev` passes `--ignore-lock` because Astro otherwise moves its dev server to the background
when an agent starts it, and the server then outlives the terminal.
