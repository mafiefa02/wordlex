# WordleX

A pnpm monorepo: two apps under `apps/`, two shared packages under `packages/`. The root
`README.md` has the map and the commands, and each app and package has its own README.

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
- `.repos/effect` is the Effect source at the installed version. Effect 4 and Effect UI are
  newer than what you remember, so look every API up there: start with `LLMS.md`, then
  `ai-docs/src/90_ui` and `ai-docs/src/51_http-server`. Never edit it or import from it.
  `pnpm sync:repos` updates it after `effect` is upgraded.

## Rules that hold everywhere

- The Dictionary and Answer Pool belong to `apps/play/src/server`. Nothing the browser can
  import may ever hold them (ADR 0003). Lint rejects an import of `#server/*` from anywhere
  else in the app except `entry.server.ts`.
- Streaks, Candidate counts and Answer quality are derived by query, never stored
  as counters (ADRs 0008, 0009, 0012). A Streak is consecutive WordleX Days with a
  win on any Track (ADR 0026). Badges are predicates re-asked over a Player's
  whole history, so `badge_award` is a cache and never the source of truth
  (ADR 0011).
- Shared versions live in the `catalog` of `pnpm-workspace.yaml`.

## `apps/play`

- The pages and the API are one Effect server. `src/api/Api.ts` is the contract, and both
  sides use it: handlers in `src/server`, the typed client in `src/api/ApiClient.ts`.
- Every API response is `{ data }` or `{ error: { code, message } }` (ADR 0023). Sign-in
  routes are the one exception: they answer in the sign-in library's shape.
- Starting a Game and sending a Guess require an `Idempotency-Key` holding a uuid, stored on
  the row they create, so a retry cannot spend a second Guess or start a second Game. On
  starting a Game that key is a credential. Read ADR 0024 before you touch it. Marking Badges
  as seen takes no key, because repeating it changes nothing.
- `/mcp` lets an assistant play. Its tools call `/api/*` inside the process, so put a rule of the
  game in the API and never in a tool (ADR 0033).
- The board, the Account, and anything else of one Player are read in the browser, never in a server
  render (ADR 0031).
- Google is the only way to sign in (ADR 0025). Signing in mints the `player` row
  and carries over today's Games only (ADR 0027).
- A server answer lives in an Effect UI query and nowhere else. Do not copy one into a Model
  (ADR 0031).
- The server reads its environment with Effect `Config`. A `VITE_` variable is built into the
  browser's code, so it can hold no secret. Declare each variable in `.env.example`.
- Queries are SQL through `effect/sql`. Look up the session with `transactAsPlayer`, never inside
  an open transaction (ADR 0006).
- A migration is a handwritten `migrations/NNNN_name.sql`. Never edit one that has run (ADR 0032).
- Before a PR that changes how a Game starts or a Guess is spent, run the `verify-play-writes`
  skill.
- Before a PR that changes what a Player sees or presses, drive the built app with the `verify-play`
  skill.

## `apps/landing`

- Static Astro, with no client framework.
- Declare each environment variable in the `astro:env` schema of `astro.config.ts` and in
  `.env.example`.

## `packages/ui`

- CSS and plain assets, with no components. It sets up `@afiefabd/design` for both apps (ADR 0016).
  Read `packages/ui/node_modules/@afiefabd/design/DESIGN.md` before you change how either app looks.
- In either app, use tokens, not raw Tailwind colours. Never tell languages apart by colour.

## Tests

Tests sit beside the code and import from `@effect/vitest`, or `vite-plus/test` in a package
without Effect.

- `*.test.ts` for logic, and for endpoints through `describeApi`, which runs the real API against
  the `db-test` container. Example: `apps/play/src/server/StartGame.test.ts`.
- `*.story.test.ts` for what a message does to a component's Model.
- `*.scene.test.ts` for what a Player sees and can press. Example:
  `apps/play/src/game/Game.scene.test.ts`.
- `*.play.test.ts` for the few cases that need real Commands and queries under the component.

## Checks

- **Run `pnpm check:changed` before you push.** It covers format, lint, types, unused code and
  the tests your change reaches. No hook runs it.
- While you work, run single files: `pnpm exec vp test run <file>`, and
  `pnpm exec effect-tsgo vp check <file>`. Plain `vp check` and `vp lint` fail, because only
  `effect-tsgo` loads the Effect lint rules.
- A commit formats and lints the staged files. CI runs the whole of `check`, `test` and `build`.
- For a migration, or for a change to sign-in or Idempotency-Keys, check as much as
  you need to.
