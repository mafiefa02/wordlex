# WordleX

A pnpm + Turborepo monorepo: three apps under `apps/`, two shared packages under
`packages/`. The root `README.md` has the map, and each app and package has its
own README.

## Where things are written down

Read what your task touches, not all of it.

- `CONTEXT.md` fixes the vocabulary: Tile, Guess, Mark, Track, Daily, Player,
  WordleX Day. Read it before you name something in the game or write text a
  Player sees. Code uses these names, and "user", "mode" and "invalid word" are
  wrong here for reasons written down there.
- `docs/decisions.md` holds the decisions that the code cannot explain. "ADR 0024",
  here or in a comment, means entry 0024 there. Read an entry before you change code
  that cites it. When a decision changes, edit its entry. Add one only when the reason
  would not fit in a comment beside the code.
- `docs/open-questions.md` holds what is still undecided.

## Rules that hold everywhere

- The Dictionary and Answer Pool belong to `apps/api`. Nothing the browser can
  import may ever hold them (ADR 0003).
- Streaks, Candidate counts and Answer quality are derived by query, never stored
  as counters (ADRs 0008, 0009, 0012). A Streak is consecutive WordleX Days with a
  win on any Track (ADR 0026). Badges are predicates re-asked over a Player's
  whole history, so `badge_award` is a cache and never the source of truth
  (ADR 0011).

## `apps/api`

- Every response is `{ data }` or `{ error: { code, message } }`, with the codes in
  `src/http.ts` (ADR 0023). `/api/auth/*` is the one exception: it answers in
  better-auth's shape.
- `POST /game` and `POST /guess` require an `Idempotency-Key` holding a uuid and
  store it on the row they create, so a retry cannot spend a second Guess or start
  a second Game. On `POST /game` that key is a credential. Read ADR 0024 before you
  touch it. `POST /me/badges/seen` takes no key, because repeating it changes
  nothing.
- Google is the only way to sign in (ADR 0025). Signing in mints the `player` row
  and carries over today's Games only (ADR 0027).

## `apps/play`

- Everything it asks the API for is a TanStack Query query or mutation, and
  `api.ts` throws `ApiError` rather than returning a result (ADR 0031). Do not add
  a separate loading flag or a second copy of a server answer. The one exception is
  the board snapshot in `board-snapshot.ts`, which only seeds the query
  (`docs/board-offline-cache-design.md`).
- Effects here subscribe to `window` or manage timers. Do not use one to fetch or
  to compute a value.
- If you are unsure of a TanStack Router or Start API, the installed packages ship
  guides that match their version. `npx @tanstack/intent@latest list` names them
  and `npx @tanstack/intent@latest load <package>#<skill>` prints one.

## `packages/ui`

- Add components with `pnpm dlx shadcn@latest add <name> -c packages/ui`, from the
  repo root. Use the design system's tokens, not raw Tailwind colours (ADR 0016).

## Checks

- **Run `pnpm check-types` before you call a code change done.** No hook runs it,
  so a type error in `apps/play` commits and pushes clean.
- While you work, run only the tests for what you changed, such as
  `pnpm --filter @wordlex/api test`. That suite needs the `db-test` container:
  `docker compose up -d --wait db-test`.
- Leave the rest to the hooks. A commit formats and lints the staged files. A push
  builds the affected packages and runs every test, so do not run the full build
  and suite by hand just before you push.
- If you are not going to push, run `pnpm test` once at the end instead.
- For a migration, or for a change to sign-in or Idempotency-Keys, check as much as
  you need to.
