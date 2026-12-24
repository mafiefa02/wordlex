---
name: verify-play-writes
description: Formally verify that a retried or concurrent start-Game or Guess request in apps/play never starts a second Game, spends a second Guess, or exceeds the Guess budget. Use before a PR that changes StartGame.ts, SubmitGuess.ts, Games.ts, GameTokens.ts, claimTodaysGames, transact, an Idempotency-Key, or a unique constraint on game or guess.
---

# Verify the writes of the play app

**The rule.** A start-Game or Guess request that is retried, or that overlaps another one, never
starts a second Game and never spends a second Guess under the same `Idempotency-Key`. A Game
never holds more Guesses than its budget.

**The harm.** A Player on a slow phone loses a row, or the whole Daily, to a request they sent once.

A test runs the orders of events that someone thought of. `Play.tla` describes the same code as
steps, one per SQL statement, and TLC tries every order of them. TLA+ fits because the danger is in
the order of the statements, not in any one of them.

## Run it

You need Java 11 or newer. The first run downloads TLC, at a pinned version and hash. It takes
about a minute.

```sh
node .claude/skills/verify-play-writes/check.ts
```

Then run the real code against Postgres. The model cannot see a mistake in the SQL text itself.

```sh
docker compose up -d --wait db-test
pnpm exec vp test run apps/play/src/server/StartGame.test.ts apps/play/src/server/SubmitGuess.test.ts
```

## Read the result

| Line | What it means |
|---|---|
| `FAIL changed: …` | The code moved on. The results are about the old code until you follow the next section. |
| `ok guesses`, `ok mixed` | The rule holds in every order of events in that scope. |
| `FAIL guesses`, `FAIL mixed` | TLC found an order that breaks the rule. The trace is printed below it. |
| `FAIL … breaks without …` | The model no longer notices a missing protection. Repair the model first. |

TLC prints a break as numbered states. Read it with the pstack `/statechart` skill, which tells it
in plain words. Then replay it against the real code as a test in `StartGame.test.ts` or
`SubmitGuess.test.ts`, one request per step. If the real code does not break, the model is wrong.
If it does, that is a bug: report it, and do not weaken the rule until it passes.

## When the covered code changed

1. Compare the changed file with its actions in `Play.tla`. The table below says which they are.
2. If you removed or reordered a protection, make the same change in the model, or remove its name
   from `GUARDS` in `check.ts`. Run the check. It must still pass.
3. If you added a statement that reads or writes `game` or `guess`, add it as its own action. Merge
   two statements only when no other request can see or change what lies between them.
4. When the model describes the code again and the check passes, record that:

   ```sh
   node .claude/skills/verify-play-writes/check.ts --synced
   ```

`synced.json` holds the hash of each covered file and the commit it was compared at. The hashes
decide, because a squash merge drops the commit.

| Code | In `Play.tla` |
|---|---|
| `StartGame.ts` `startOrResume` | `Find`, `CommitGame` |
| `StartGame.ts` `claimGame` | `InsertGame`, `LookUpGame` |
| `SubmitGuess.ts` `spendGuess` | `LockGame`, `ReadBoard`, `CheckKey`, `InsertGuess`, `CommitGuess` |
| `Games.ts` `gameForRequest` | `Mine` |
| `GameTokens.ts` `give` | `Receive` |
| `Players.ts` `claimTodaysGames` | `SignIn` |
| `Database.ts` `transact` | `Abort`, and that nothing is visible before a commit |
| Unique constraints in `migrations/0000` and `0005`, on the `uuid` keys of `0009` | `Collide`, `SameRow` |

## What it covers

- **`guesses`:** four overlapping Guesses on one open Game with a budget of 2 rows, using up to
  three keys and two words, right or wrong.
- **`mixed`:** any three starts and Guesses from two browsers, which can sign in to the same
  Account once and sign out again.
- In both, any request can be cut off before its commit, and any answer can be lost after it.

These scopes are small on purpose. A break in this kind of code almost always shows with two or
three requests, but a pass is about these scopes and is not a proof for every number.

## What it does not cover

- **One Guess key can be spent once in each of two Games.** Keys are unique inside a Game. If an
  anonymous Guess is lost on its way back, and the Player then signs in to an Account that already
  has its own Game on that Daily, a retry with the same key lands in the Account's Game. ADR 0027
  makes that Game the one that counts. The app cannot reach this today, because signing in leaves
  the page and a key lives only in the page. The check prints this case so that nobody forgets it.
- The words themselves: the Dictionary, Marks, Unknown Words and Badges. An Unknown Word writes no
  row in `game` or `guess`.
- Midnight in Jakarta, when the Daily changes.
- Two different Accounts. Every sign-in in the model is to the same one.
- Postgres itself. The model assumes that READ COMMITTED, row locks and unique constraints work as
  documented.
