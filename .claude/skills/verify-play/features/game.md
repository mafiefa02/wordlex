# Playing a Game

A Player opens a Track, types words, and gets a Mark for each Tile until they win or run out of
Guesses.

## Sub-features

- `track` opens a Track from the URL or the list of Tracks, and falls back for each half of a bad URL.
- `type` fills and empties the row from the screen and from a physical keyboard.
- `refuse` shakes a short row and an Unknown Word, and spends no row.
- `first-guess` starts the Game on the first Enter, without a second press.
- `end` turns the row, then opens the result.

## How to get to it (user POV)

- Open `/`, or a link such as `/?lang=jv&length=7`.
- Press a Track in the sidebar, or in the panel that the header opens below 900px.
- Type, or press the keys on the screen.

## Driving it with preview_evaluate

Preconditions: `stack.ts doctor` is all `ok`, and `stack.ts reset` has run.

- **Bad URL.** Open `/?lang=jv&length=99`. The address becomes `/?lang=jv`, and `play.read().track`
  starts
  with "Basa Jawa, 5 letters".
- **Refusals.** On `/?length=6`, press three letters and Enter. The note under the board says
  "Not enough letters.".
  Then `play.guess("zzzzzz")`. The note says "Not in our dictionary yet. We noted it.", and the row keeps
  its letters.
- **First Guess.** Empty the row, then `play.guess("<other>")`. The first row has Marks. The network
  log shows `POST /api/guess` with a 401, `POST /api/game`, and `POST /api/guess` with a 200.
- **Win.** `play.guess("<answer>")`, then `play.result()`. The result says "Solved in 2".
- **Loss.** On another Track, send as many other words as the budget has rows. The sheet says "Out of
  guesses", and the Answer is nowhere in `document.body.innerText`.
- **Keyboard alone.** Reload an unplayed Track and play it with `preview_act` `press` only. Escape
  puts the sheet away.
- **Screen keys.** `play.click(play.button("Q"))` types a letter.

## Gotchas

- A Track has one Game a day. Use another Track, or `stack.ts reset`, for each new Game.
- A focused button or link keeps its own Enter. Press Enter with nothing focused to send the row.
- The keys take their Marks only after the row has turned, about a second after the answer.
