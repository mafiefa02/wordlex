# @wordlex/play

The game and its API: one Effect 4 server that renders Effect UI pages and answers `/api/*`
and `/mcp`.

| Path | What it is |
|---|---|
| `src/entry.server.ts` | The whole server, as one Layer: the API, the MCP server and every page |
| `src/entry.client.ts` | Hydrates the page in the browser |
| `src/routes.ts`, `src/App.ts` | The typed routes, and the root that picks a page |
| `src/pages/` | One component per page |
| `src/game/` | The board, the keyboards, the result sheet, sharing, and the queries behind them |
| `src/today/` | The list of Tracks, how the Player stands on each, and which one comes next |
| `src/account/` | Signing in and out, and the Account menu |
| `src/components/` | What several parts share: the logo, the icons, the button's look |
| `src/styles.css` | Every keyframe of the board's motion |
| `src/api/` | The API contract and the typed client. The browser imports these. |
| `src/server/` | Handlers and everything else the browser must never import (ADR 0003) |
| `migrations/` | The database, as SQL files that run in order |

`#api/Api` in an import means `src/api/Api.ts`.

## The page

There is one page, `/`. The Track is in its URL, as `/?lang=jv&length=7`, so every Track in the
list is a link. A value that is not a language or a length falls back by itself: `?lang=jv&length=99`
opens Javanese with 5 Tiles. A half that is the default, `en` or `5`, is left out of the links.

**The server renders the shell, and the browser asks for the board.** The header, the list of
Tracks, and an empty board of the right shape are in the HTML. A render carries no cookies, so it cannot know
whose board to draw. A reload shows the last board at once, from the browser's storage: see
[The saved board](../../docs/board-offline-cache-design.md).

**One list of Tracks, in two places.** From 900px it is in a sidebar. Below that, the button in the
header opens it as a panel. `GetToday` says how the Player stands on each Track, and `KeepBoard`
writes every Guess into it. Without that answer the list is still links.

**A focused link keeps Enter.** So choosing a Track gives focus up, and the next Enter sends the row.

**The first Enter starts the Game.** Typing needs no Game. The first Guess gets `NO_GAME_TOKEN`, so
the page starts a Game and sends the same Guess again, with the same `Idempotency-Key` (ADR 0022).
`src/game/Guesses.ts` does this, and holds every key. A Guess that gets no answer keeps its key, so the
next Enter cannot spend a second row (ADR 0024).

**A Guess outlives its screen.** A Player who opens another Track while a Guess is out still spent
it. `SendGuess` lets the request finish, and then has the list of Tracks read again, and the board if
they came back.

**Motion is in CSS, and `src/game/Game.ts` waits for it.** The durations are in both places. Every
animation runs once, except the wave of a row whose Guess is out. All of it is off for a Player who
asked for less motion.

## Run it for the first time

1. Start the development database: `docker compose up -d --wait db`.
2. Fill in the blank variables in `apps/play/.env`. `.env.example` says how to make each one.
3. Create the tables and load the words:

   ```sh
   pnpm --filter @wordlex/play db:migrate
   pnpm --filter @wordlex/play db:seed
   ```

4. Run `pnpm dev:play` and open http://localhost:3001/api/health.

A server that lacks a variable answers every request with a 500, and its log names the variable.

## The API

`src/api/Api.ts` is the contract: every endpoint, what it takes, and every way it can fail.

| Endpoint | What it does |
|---|---|
| `GET /api/health` | The WordleX Day, or a 503 while the database does not answer |
| `GET /api/daily` | How this Player stands on every Track |
| `GET /api/daily/:language/:length` | One board |
| `POST /api/game` | Starts a Game or resumes it. The only thing that creates one. |
| `POST /api/guess` | Sends a Guess |
| `GET /api/me` | The Account, its Streak and its Badges |
| `GET /api/me/history` | The WordleX Days this Player played |
| `POST /api/me/badges/seen` | Marks every Badge as shown |
| `/api/auth/*` | Signing in and out, in the shape of better-auth (ADR 0023) |

A failure is `{ error: { code, message } }` on the wire. The typed client turns it into
`{ _tag: code, message }`, so you branch on it with `Effect.catchTag("NO_GAME_TOKEN", …)`.
`GAME_OVER` also carries the finished board, as `game`.

Every write needs this app's own `Origin`, and the first two POSTs need a uuid in
`Idempotency-Key`. With `curl`:

```sh
curl -X POST localhost:3001/api/game -b jar -c jar \
  -H "Origin: http://localhost:3001" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H "Content-Type: application/json" -d '{"language":"en","length":5}'
```

To sign in locally, create a Google OAuth client of type "Web application". Its redirect URI must be
exactly `http://localhost:3001/api/auth/callback/google`.

## The MCP server

`/mcp` lets an AI assistant play today's Dailies for the person it talks to. It is public, and needs
no sign-in. Any MCP client connects with the URL alone, over Streamable HTTP:
`https://play.wordlex.afiefabd.com/mcp`.

| Tool | What it does |
|---|---|
| `get_today` | Lists the open Tracks, and gives the `start_key` |
| `start_game` | Starts a Game on a Track, and gives the `game` that names it |
| `send_guess` | Sends a Guess, and returns the board. After the last one, also the Answer and a result to share. |

The tools are in `src/server/McpTools.ts`. They call `/api/*` inside the process, so a change to a rule
of the game belongs in the API and not there. `src/server/McpLive.ts` is the connection. Read ADR 0033
before you change either one.

To call it without a client:

```sh
curl localhost:3001/mcp \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_today","arguments":{}}}'
```

A web page of another site cannot call it: a request with an `Origin` gets a 403.

## The database

Two connections (ADR 0006). The app uses `DATABASE_URL`, which is the pooler in production. The
two commands below use `DIRECT_URL`, because the pooler can hand each statement to a different
backend.

- **`pnpm db:migrate`** runs the files in `migrations/` that this database has not run. Add
  `--dry-run` to print them and change nothing. To add a migration, write `NNNN_name.sql` with the
  next number, and never edit one that has run (ADR 0032).
- **`pnpm db:seed`** loads `data/words.csv`. It never overwrites a word that a person has reviewed
  (ADR 0018).

pg_cron installs into one database per server, the one that `docker-compose.yml` names. Migration
`0000` needs it, so it cannot run in any other database of that server.

## Tests

The tests of the page need nothing: `pnpm exec vp test run apps/play/src/game`. The tests of the API
need the test database:

```sh
docker compose up -d --wait db-test
pnpm exec vp test run apps/play/src/server
```

They run the real API against a real Postgres, and empty its tables before each case. The address
is fixed in `src/server/testing/TestServer.ts`, so no variable in your shell can point them at the
database you develop against. A lock makes the files take turns on it.

To play the built app in a browser, with a database of its own, use the `verify-play` skill. To sign
in on your own development server without Google, run
`pnpm --filter @wordlex/play db:session` and set the cookie it prints.

## Build

`pnpm build` writes the browser files to `dist/client` and a web handler to `dist/server/index.js`.
`pnpm start` serves both on this machine. On Vercel, `api/index.js` exports that handler as a
function and `vercel.ts` sends it every path that is not a file.

## Environment

`.env.example` lists every variable. `pnpm dev`, `pnpm start` and the database commands read
`.env`. A variable already set in the shell wins.
