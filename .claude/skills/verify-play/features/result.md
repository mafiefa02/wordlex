# The result sheet

A finished Game ends in a sheet that shows its Marks, and shares them as text or as an image.

## Sub-features

- `sheet` opens by itself after the last row, and closes from its button, Escape, or a press outside.
- `reopen` shows the sheet again from "See result".
- `next` leads to the next unfinished Track.
- `copy` puts the emoji grid on the clipboard.
- `image` shares or saves a 1080x1920 PNG.
- `answer` keeps the Answer of a lost Game until rollover.

## How to get to it (user POV)

- Finish a Game.
- Open a Track whose Game is finished, and press **See result**.

## Driving it with preview_evaluate

Preconditions: one won Game and one lost Game, from [`game.md`](game.md).

- **Reopen.** Reload the Track. The board shows without the sheet. `play.click(play.button("See
  result"))`, then `play.result()`.
- **Close.** Press Escape. Open it again, then use `preview_act` to click the board. Both close it.
- **Next.** The link names another length of the same language, or the first open Track of another one.
  Click it: that Track opens without a sheet. With all twelve finished there is no such link, and the
  image button is the blue one.
- **Copy.** Replace the clipboard first:
  `navigator.clipboard.writeText = async (text) => { window.copied = text }`. Click "Copy result".
  The button says "Copied", and `window.copied` has squares and no word of the Game.
- **Image.** Wait until "Save image" is enabled, and click it. The download is named
  `wordlex-<language>-<length>-<day>.png`. Open it: it has no letters.
- **Answer.** On the lost Game, the sheet and `localStorage` do not hold `<answer>`.

## Gotchas

- The button says "Share image" in a browser that hands files to a share sheet, and "Save image" in
  one that does not. The T3 browser is the second kind.
- The Answer appears at 00:00 WIB in a sheet that is open then. `ResultSheet.scene.test.ts` covers it.
