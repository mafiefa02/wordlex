# The list of Tracks

A Player sees which of today's Tracks they have played, and opens any of them.

## Sub-features

- `status` says for each Track: not played, how many Guesses are used, solved, or not solved.
- `count` says how many of the twelve are finished.
- `panel` is the same list below 900px, opened from the button in the header.
- `focus` gives Enter back to the board after a Track is chosen.

## How to get to it (user POV)

- From 900px, look at the sidebar.
- Below that, press the name of the Track in the header.

## Driving it with preview_evaluate

Preconditions: `stack.ts reset` has run.

- **Playing.** On `/`, `play.guess("<other>")`. `play.read().today[0]` is "English, 5 letters, 1 of 6
  guesses used", and the network log shows no second `GET /api/daily`.
- **Finished.** `play.guess("<answer>")`. The label says "solved in 2", and the sidebar says "1 of 12".
  Lose another Track: its label says "not solved". Neither shows before the row has turned.
- **Kept.** `play.track("Basa Sunda, 7 letters")`. The first two statuses are still there.
- **Focus.** With `preview_act`, click a Track in the sidebar, type a word, and press Enter. The row is
  sent. Do it again with Tab and Enter instead of the click.
- **Panel.** At 390px, press the button in the header. Letters do not reach the board while it is
  open. Escape closes it, and focus is back on the button if the keyboard opened it. A press outside
  closes it too. Choose a Track, type, and press Enter: the row is sent.

## Gotchas

- `play.track` presses the link of the sidebar, also where the sidebar is hidden. Press the panel's own
  link to test the panel.
- No cell is ever green or amber. Those mean a Mark.
