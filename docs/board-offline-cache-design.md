# The saved board

`apps/play` keeps the last board of each Track in the browser. When a Player opens the page again,
that board shows at once, while the API is asked for the real one. It makes a reload look instant. It
does not make the game work offline: a Guess still needs the API.

## What is saved

`GetBoard` is the Effect UI query that holds a board. It has `persist: true`, and
`src/game/BoardSnapshots.ts` gives Effect UI's `QueryPersistence` the browser's `localStorage`. Each
board that the API returns is saved, from a read or from a Guess.

One Schema in `src/game/GetBoard.ts` decides what reaches the disk and what comes back:

- **It leaves out the Answer.** The API sends the Answer as soon as a Game ends, but a lost board
  keeps it from the Player until rollover. In storage it would be readable for hours before that.
- **It refuses a board whose WordleX Day is over.** The refused entry is deleted.

Nothing else is saved: no typed letters, Game tokens, `Idempotency-Key`s, or Account data.

## A saved board is only a start

A restored board counts as stale, so opening a Track always reads the API too, and the API's board
replaces the saved one. If that read fails, the saved board stays, because it is the last thing the
server said.

Two limits follow:

- A lost Game reveals its Answer at rollover only if the read worked. A page that opened on a saved
  board, whose read failed, and that is still open at 00:00 WIB shows no Answer until a reload.
- An open board does not change at rollover. Enter on it asks the Player to refresh. If the day ends
  while a first Guess is out, no Game is started from the old board.

## Signing out

Signing out clears the saved boards before the page loads again, so the next person at this browser
does not see them. It removes only the keys of saved boards, including the ones that the app before
this one wrote.

`QueryPersistence` writes a second late, and writes whatever is waiting when the page closes. A board
that arrived just before the sign-out would come back that way, so `BoardSnapshots.clear` also stops
every later write.

## When storage fails

A browser can refuse `localStorage`, or run out of room. The game then runs without saved boards. A
saved entry that cannot be read is dropped.

`src/game/BoardSnapshots.test.ts` covers each rule on this page.
