# What to verify in the play app

Read the file of each feature that your change touches. Every recipe starts from
`stack.ts up`, `stack.ts reset`, and `page.js` loaded into the page.

| Feature | File |
|---|---|
| Playing a Game: Tracks, both keyboards, refusals, a win, and a loss | [`game.md`](game.md) |
| The list of Tracks: the sidebar, the panel, and what each Track says | [`today.md`](today.md) |
| The result sheet, and sharing | [`result.md`](result.md) |
| Failures: the API is down, or an answer is lost | [`failures.md`](failures.md) |
| Signing in, the Account menu, and signing out | [`account.md`](account.md) |
| The board saved in the browser | [`saved-board.md`](saved-board.md) |
| An assistant that plays through `/mcp` | [`mcp.md`](mcp.md) |

Write `<answer>` for the Track's Answer and `<other>` for one of its other words, from
`stack.ts words`. Report a step that you could not run as not verified.
