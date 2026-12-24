---
name: verify-play
description: Drive the real play app (apps/play, the WordleX game) in a browser, on its production build and a database of its own. Use to prove that a change to the board, the keyboards, the list of Tracks, the result sheet, sign-in, sharing or the saved board works for a Player, or to take screenshots of a Game.
---

# Verify the play app

This skill runs the built app the way Vercel does, over a Postgres that is thrown away. It never
reads `apps/play/.env`, so it cannot reach another database.

You need Docker. Ports 3001 and 5440 must be free. Two runs on one machine would share both ports
and the container `wordlex-verify-play-db`, so do not start a second one.

## Launch

```sh
node .claude/skills/verify-play/stack.ts up
```

`up` starts the database, runs the migrations, loads the 187,571 words, builds the app, and starts
it at http://localhost:3001. It returns when the API answers. After a change to the code, run `down`
and `up` again.

## Doctor

```sh
node .claude/skills/verify-play/stack.ts doctor
```

Run it first when anything looks wrong. Every line must start with `ok`. It also catches a page that
names a script from an older build. Such a page renders and then ignores every key.

## Drive

Use the T3 Code browser tools (`preview_open`, `preview_evaluate`, `preview_act`,
`preview_snapshot`).

1. Print the Answers: `node .claude/skills/verify-play/stack.ts words`. Each line ends with six
   other words of that Track, which is enough to lose a Game.
2. Open `http://localhost:3001/?lang=en&length=6`.
3. Pass the whole of `page.js` to `preview_evaluate`. Do it again after every page load.
4. Drive the page through `play`:

   ```js
   (async () => { await play.ready(); await play.guess("carrot"); return play.read(); })()
   ```

`play.press` sends keys from inside the page. For focus, Tab, and "keyboard alone", use
`preview_act` with `press`, which sends real ones.

| Command | What it does |
|---|---|
| `stack.ts reset` | Deletes every Game, so that each Track is unplayed again |
| `stack.ts session ['name=value']` | Prints the cookie of a new signed-in Account. The Games in the cookies you pass move to it. |
| `stack.ts stop` and `start` | Takes the API away and brings it back |

[`features/`](features/README.md) has one recipe per feature.

## Evidence

- Play through the page. Do not write a row or a storage key to reach a state.
- Capture the press and the state after it, not only the last screen.
- `play.read()` is evidence of text and focus. Take a screenshot for anything visual, and call
  `play.still()` before it.
- Look at desktop and phone width, and at both themes. The layout changes at 900px. The theme is the `wordlex-theme` cookie.
- Google cannot be reached, so a session comes from `stack.ts session`. Say so when you report.
- Put files in a folder outside the repo. `down` does not touch them.

## Traps

- **A tab that nobody looks at can stop drawing.** Animations freeze, popups stay open, and focus
  does not move. Keep an `await` running in `preview_evaluate` while you wait, and call
  `play.still()`, which fails in that case.
- **`preview_resize` can refuse a second size.** Open one tab per width.
- **`preview_evaluate` stops after 15 seconds.** Split a long Game over several calls.

## Clean up

```sh
node .claude/skills/verify-play/stack.ts down
```

`down` stops the server it started, by its PID, and removes the container. Close your tabs.
