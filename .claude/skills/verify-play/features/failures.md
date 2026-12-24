# Failures

When the API does not answer, the Player is told, loses nothing, and can try again.

## Sub-features

- `read` stands a message in the middle of the empty board, with "Try again".
- `send` keeps the row of a Guess that got no answer, and sends it again on Enter.

## How to get to it (user POV)

- Open a Track, or press Enter on a full row, while the network or the API is down.

## Driving it with preview_evaluate

Preconditions: a loaded page on an unplayed Track.

- **Lost Guess.** Run `stack.ts stop`. Type a full row and press Enter. The strip under the board says
  "Could not send that guess. Press Enter to try again.", and the row keeps its letters.
- **Failed read.** `play.track("Basa Sunda, 5")`. The board says "Could not reach the game.". Press "Try
  again": the message comes back.
- **Recovery.** Run `stack.ts start`. Press "Try again". The board opens. Go back to the first Track,
  type the same word, and press Enter. One row is spent, not two.

## Gotchas

- Load the page before `stack.ts stop`. A stopped server cannot serve the page either.
- A finished answer that was lost on the way cannot be made here. `Guesses.test.ts` covers it, and the
  `verify-play-writes` skill covers the server's half.
- A list of Tracks that could not be read cannot be made here either, because the page would not load.
  `App.play.test.ts` covers it.
