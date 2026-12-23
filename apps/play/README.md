# @wordlex/play

The game and its API: one Effect 4 server that renders Effect UI pages and answers `/api/*`.
Today it is a skeleton with one page and one endpoint.

| Path | What it is |
|---|---|
| `src/entry.server.ts` | The whole server, as one Layer: the API and every page |
| `src/entry.client.ts` | Hydrates the page in the browser |
| `src/routes.ts`, `src/App.ts` | The typed routes, and the root that picks a page |
| `src/pages/` | One component per page |
| `src/queries/` | Server data that components read |
| `src/api/` | The API contract and the typed client. The browser imports these. |
| `src/server/` | Handlers and everything else the browser must never import (ADR 0003) |

`#api/Api` in an import means `src/api/Api.ts`.

A page calls the API through the same client on both sides. In the browser that is a fetch. During
a server render, `src/server/InProcessHttpClient.ts` hands the request straight to the router.

## Build

`pnpm build` writes the browser files to `dist/client` and a web handler to `dist/server/index.js`.
`pnpm start` serves both on this machine. On Vercel, `api/index.js` exports that handler as a
function and `vercel.ts` sends it every path that is not a file.

## Environment

`.env.example` lists every variable. `pnpm dev` and `pnpm start` read `.env`. A variable already
set in the shell wins.
