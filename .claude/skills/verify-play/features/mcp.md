# An assistant that plays through `/mcp`

This recipe needs no browser. The MCP Inspector is a real client, and `--cli` runs one request and
exits. Install it in an empty folder outside the repo, because npm refuses this repo's Node pin. Set
`MCP_CATALOG_PATH` to a file there too, or it writes to your home folder.

```sh
export MCP_CATALOG_PATH=$PWD/catalog.json
npm install @modelcontextprotocol/inspector
mcp() { npx mcp-inspector --cli http://localhost:3001/mcp --transport http "$@"; }

mcp --method tools/list
mcp --method tools/call --tool-name get_today
mcp --method tools/call --tool-name start_game --tool-arg track=en-5 --tool-arg start_key=<start_key>
mcp --method tools/call --tool-name send_guess --tool-arg game=<game> --tool-arg word=<other>
mcp --method tools/call --tool-name send_guess --tool-arg game=<game> --tool-arg word=<answer>
```

- `tools/list` names three tools.
- No reply holds `answer` or `share` before the Game is over. The last one holds both, and `share` has
  no letters of a Guess.
- The last command again gives the same board, and no second Guess.
- A `start_key` with one character changed is refused.

The Inspector shakes hands first, as clients did before MCP 2026-07-28. To test a newer client, use
`@modelcontextprotocol/client` with `versionNegotiation: { mode: { pin: "2026-07-28" } }`.
