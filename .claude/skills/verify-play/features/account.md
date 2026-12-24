# The Account

A Player signs in with Google, sees who they are, and signs out.

## Sub-features

- `dialog` opens from "Sign in", keeps focus inside, and gives it back.
- `carry` moves today's anonymous Games to the Account.
- `menu` shows the name and the email address, with "Sign out".
- `sign-out` ends the session and clears the saved boards.

## How to get to it (user POV)

- Press **Sign in** in the header, or at the foot of the sidebar from 900px.
- Signed in, press the picture that takes its place.

## Driving it with preview_act

Preconditions: `stack.ts reset` has run.

- **Dialog.** Below 900px, press Tab three times and Enter. Focus is on "Continue with Google". Tab goes through the links
  and "Close", and comes back. Escape closes the dialog, and focus is on "Sign in".
- **Mouse.** Click "Sign in", then click outside the dialog. Type a full row and press Enter: the row
  is sent, and the dialog stays closed.
- **Carry.** Play one Guess with `curl` and a cookie jar, and pass its `wordlex_game_…` cookie to
  `stack.ts session`. Set the printed cookie with `document.cookie`, and load that Track. The Guess is
  there, and the picture is there.
- **Sign out.** Open the menu and click "Sign out". The page loads again, the button says "Sign in",
  the board is empty, and `play.read().saved` is `[]`.

## Gotchas

- "Continue with Google" leaves for Google with a client id that does not exist. Do not press it.
  `AccountControl.play.test.ts` covers a sign-in that fails.
- The Game cookies are `HttpOnly`, so the page cannot read them. That is why **Carry** uses `curl`.
