# WordleX

A daily word game in English, Bahasa Indonesia, Sundanese, Javanese and Afrikaans.

Start with `CONTEXT.md` for the vocabulary, `docs/decisions.md` for the decisions, and
`docs/open-questions.md` for what is deliberately still open.

## Running it

```sh
node scripts/setup-worktree.ts
pnpm dev
```

You need Node 24 or newer to start the setup script, and pnpm. The script installs the
dependencies along with the pinned Node, creates each app's `.env` from its `.env.example`,
and clones the Effect source into `.repos/effect`. In T3 Code it runs on every new worktree.

- Landing page: http://localhost:3000
- Play, and its API: http://localhost:3001 and http://localhost:3001/api/health

| Command | What it does |
|---|---|
| `pnpm dev` | Both dev servers. `pnpm dev:play` and `pnpm dev:landing` start one. |
| `pnpm check` | Format, lint, types and unused code, for the whole repo |
| `pnpm check:changed` | `check`, then only the tests your changes reach. Run it before a push. |
| `pnpm test` | Every test |
| `pnpm build` | Both apps |
| `pnpm fmt` | Format everything |
| `pnpm --filter @wordlex/play start` | Serve the built play app |

These scripts run [Vite+](https://viteplus.dev) (`vp`), which bundles the dev server, test
runner, formatter, linter and Git hooks. The repo installs its own copy, so you do not need a
global one. If you have one, `vp run check` is the same as `pnpm check`.

`docker compose up -d --wait` starts two Postgres containers on Supabase's image, so
`pg_cron` is the same one production has (ADR 0019). `db` on 5432 is for development, and
`db-test` on 5433 is for tests. `pnpm test` needs `db-test`, which every worktree shares.
[`apps/play`](apps/play) says how to fill the development database.

## Layout

| Path | What it is |
|---|---|
| [`apps/landing`](apps/landing) | Astro, static, `wordlex.afiefabd.com` |
| [`apps/play`](apps/play) | Effect UI, its HTTP API and an MCP server in one server, `play.wordlex.afiefabd.com` |
| [`packages/domain`](packages/domain) | The vocabulary, as types and functions |
| [`packages/ui`](packages/ui) | The design system: tokens, fonts, theme script and artwork |

Each has its own README. The one hard rule is that the Dictionary and Answer Pool stay on
the server (ADR 0003).
