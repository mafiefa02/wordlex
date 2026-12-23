# The saved board

The last board of each Track is kept in the browser, so a reload shows it at once.

## Sub-features

- `seed` shows the saved board before the API answers.
- `real` replaces it with the API's board.
- `drop` ignores a board of an earlier WordleX Day.

## How to get to it (user POV)

- Reload a Track that has at least one Guess.

## Driving it with preview_evaluate

Preconditions: a Track with one Guess.

- **Saved.** Wait two seconds, because a save is written a second late. `play.read().saved` has one
  entry with the Guess and no `answer`.
- **Seed.** Delete the Game with `stack.ts reset`, and reload. The Guess shows for a moment, and the
  API's empty board replaces it.
- **Stale.** `BoardSnapshots.test.ts` covers a board of an earlier day.

## Gotchas

- A saved board never makes a Guess possible offline. Enter still needs the API.
