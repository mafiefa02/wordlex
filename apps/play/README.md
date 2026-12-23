# @wordlex/play

The game and its API: one Effect 4 server that renders Effect UI pages and answers `/api/*`.
The API is complete. The pages are still a placeholder.

| Path | What it is |
|---|---|
| `src/entry.server.ts` | The whole server, as one Layer: the API and every page |
| `src/entry.client.ts` | Hydrates the page in the browser |
| `src/routes.ts`, `src/App.ts` | The typed routes, and the root that picks a page |
| `src/pages/` | One component per page |
| `src/queries/` | Server data that components read |
| `src/api/` | The API contract and the typed client. The browser imports these. |
| `src/server/` | Handlers and everything else the browser must never import (ADR 0003) |
| `migrations/` | The database, as SQL files that run in order |

`#api/Api` in an import means `src/api/Api.ts`.

A page calls the API through the same client on both sides. In the browser that is a fetch. During
a server render, `src/server/InProcessHttpClient.ts` hands the request straight to the router. That
request carries no cookies, so a server render sees an anonymous Player with no Game.

## Run it for the first time

1. Start the development database: `docker compose up -d --wait db`.
2. Fill in the blank variables in `apps/play/.env`. `.env.example` says how to make each one.
3. Create the tables and load the 124,734 words:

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
| `GET /api/daily` | How this Player stands on all twelve Tracks |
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

```sh
docker compose up -d --wait db-test
pnpm exec vp test run apps/play/src/server
```

They run the real API against a real Postgres, and empty its tables before each case. The address
is fixed in `src/server/testing/TestServer.ts`, so no variable in your shell can point them at the
database you develop against. A lock makes the files take turns on it.

## Build

`pnpm build` writes the browser files to `dist/client` and a web handler to `dist/server/index.js`.
`pnpm start` serves both on this machine. On Vercel, `api/index.js` exports that handler as a
function and `vercel.ts` sends it every path that is not a file.

## Environment

`.env.example` lists every variable. `pnpm dev`, `pnpm start` and the database commands read
`.env`. A variable already set in the shell wins.
