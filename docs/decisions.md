# Decisions

The choices that the code alone cannot explain, and that someone could undo by
accident. A comment that says "ADR 0024" means entry 0024 here.

When a decision changes, edit its entry. Add an entry only when the reason would not
fit in a comment beside the code. Delete one that no longer matters, along with the
comments that cite it.

Missing numbers were dropped on purpose. The original long records are in git:
`git show ddad263:docs/adr/` lists them.

## The words

### 0003: Everything is checked on the server

The Answer and the Dictionary never reach the browser. Badges and Streaks are worth
nothing if a browser can report its own results. The Dictionary is not a secret, but
checking it on the server is how we learn which real words it is missing.

A word the Dictionary lacks must never spend a row. The pages and the API are one app, so
the server's side of it is `apps/play/src/server`. Only that code may read the word lists or
hold the database connection string. A lint rule stops browser code from importing it.

### 0004: How the word lists are derived

`scripts/build-words.mjs` builds them, and `data/README.md` credits the sources. Eight of its
choices look like bugs:

- The Sundanese Dictionary contains the whole Indonesian one, and the Javanese Dictionary
  contains many Indonesian words. The languages share a lot of vocabulary, and accepting
  an Indonesian word does less harm than refusing a real Sundanese one.
- An Indonesian word becomes a Sundanese or Javanese Answer only if the basic vocabulary of
  Saka-NLP 0.4.0 has it too. The Google lexicon does not count as proof, because it
  contains Indonesian words itself.
- Saka-NLP 0.2.8 only adds words to the Dictionary and never to the Answer Pool. Its
  Javanese half is mostly Indonesian words, and its author has since withdrawn it.
- The Indonesian source has few inflected words: it has `warna` and not `warnai`. The build
  adds the ones that film subtitles use, if a known word is left after the prefix and the
  suffix are taken off. They can be typed, but they are never Answers. The test is loose, so
  a few names and typing errors pass it too.
- The Indonesian proper-noun filter also drops real words such as `agenda`. Nobody
  reviews the pools before launch, and a blunt filter beats none. It is also what keeps
  `allah` from being served as a puzzle.
- An Afrikaans word becomes an Answer only if the NCHLT dictionary has it, because people checked
  that one by hand and took the names out. The Google lexicon and the spellchecker only add
  words to type.
- The Afrikaans spellchecker stores endings as rules: `vry/H` stands for `vryheid` too. The build
  applies them, or it would refuse everyday words. Some words made that way are never used.
- The English filter needs macOS, for the cased dictionary at `/usr/share/dict/web2`.

No public profanity list exists for Indonesian, Sundanese, Javanese or Afrikaans. We wrote
`data/not-answers.txt` by hand. It also holds names and foreign words that the filters miss.
`data/extra-words.csv` is the opposite: words that every source lacks.

### 0009: Unknown Words are recorded and reviewed by a speaker

A Candidate's weight is the number of distinct Players who typed it, not the number of
attempts. An attempt stores only its Game, because the Game knows the Track and the Player.
The weight is `count(distinct coalesce(game.player_id, game.id))`, over the Games that no assistant
played (0033).

Nothing is added to the Dictionary automatically, because that is how Indonesian would leak
into Javanese. Do not cap how many one Game can record: a Sundanese speaker who hits many
rejections is the best evidence we get.

### 0012: Answer Pools ship unreviewed and are cleaned from play

Two signals flag a word: its Solve Rate, and whether anyone has ever typed it. Neither
removes a word on its own, because a low Solve Rate often means a hard word.

Solve Rate is Games won over Games finished. It includes anonymous Games. It excludes Abandoned
ones, and those that an assistant played (0033).

### 0018: The word lists live in one Postgres table

They are rows, not files, so that a reviewer's correction does not need a deploy. For
the same reason the table is never cached in memory.

`status = 'rejected'` means "not a real word". `in_answer_pool = false` means "a real
word, but a bad Answer".

The seed must never overwrite a row that a human reviewed. A trigger sets `reviewed_at` on
every word that anyone but the seed adds, changes or judges, so a reviewer has nothing to
remember. To replace a word, reject it and add the right one. If you rename its row instead,
the next seed adds the old word again.

## The day

### 0005: Daily only, with one global rollover at 00:00 WIB

There is no practice mode, so every Game counts. Everyone changes word at the same
instant. Local midnight would split Players across different words and would mean
trusting the browser's clock.

### 0019: Dailies are issued ahead and frozen once live

The Answer is stored, not computed from a hash of the date. Removing a word from the
pool would shift a hash and change past Answers.

- `pg_cron` keeps seven days ready. The read path also inserts a missing Daily, so a
  failed job never causes an outage.
- A trigger refuses any change to a Daily whose day has started. A bad Answer stays
  until rollover.
- `wordlex_day()` in SQL is a deliberate second copy of `packages/domain/src/day.ts`.
  Keep it `STABLE`. `IMMUTABLE` would let Postgres freeze the date in a cached plan.
- When a pool runs out, it starts again as the next Rotation. A unique constraint keeps a word
  to one Daily per Rotation, because two days issued at once cannot see each other's word.
- `word` and `daily` accept only the Tracks of `packages/domain/src/track.ts`. A new
  language or length needs a migration that widens both checks.

## Players and Games

### 0008: Streaks are derived, never stored

A stored counter would be wrong for every past Player the day the rule changes. A
Player adds at most one Game per Track a day, so the query is cheap.

### 0011: Badges reward breadth and persistence

The Badges are a list in `apps/play/src/server/Badges.ts`, names included. Nobody edits them
without a deploy, because each one needs code that earns it.

No Badge rewards speed, a high win rate or a low Guess count. A "solved in one" Badge
would make it worth playing anonymously first to learn the Answer (0010).

"Four Languages" takes any four. "Every Track" and "Full House" ask for every Track that exists, so
a new language makes them harder. A Player who has one keeps it, because an award is never taken
back. `all-twelve-tracks` keeps its id from when there were twelve.

`badge_award` is a cache, so that the app can show what is new. It is written at the three
moments the earned set can change: a Game's first Guess, the end of a Game, and a sign-in that
carries Games over (0027).

### 0020: Nothing deletes a Player

Old Games and Unknown Words are evidence that improves with age. Foreign keys to
`player` are `ON DELETE RESTRICT` for that reason. Deleting an Account sets
`player.account_id` to null and keeps the Player, and nobody can reach that history
again.

### 0022: Anonymous play is scoped to one Game

An anonymous visitor has no `player` row. They hold a signed Game token, one per Track,
that expires at rollover. Losing it loses the Game.

- `game.player_id` is null for these Games. Review queries use that null to treat
  anonymous evidence as weaker.
- `POST /api/guess` without a token is a 401 and never starts a Game. Otherwise clearing
  a cookie would restart the day unnoticed.
- The page answers that 401 by starting the Game and sending the same Guess again. Pressing
  Enter on a full row is how a Player asks to play, so there is no Play button. It does this only
  for a board of the current WordleX Day. It keeps one start key per Daily for the visit, so a cookie
  cleared later in the visit that started the Game gets a 422, not a second Game. Do not start a Game when a page
  opens: a Game with no Guess is Abandoned and pollutes the Solve Rate (0012).
- A token never opens a Game that belongs to someone else's Player, because signing out
  leaves tokens behind.
- Every write needs this app's own `Origin`, which is the origin of `BETTER_AUTH_URL`. A browser
  sends a cross-site form POST without asking, and one to `/api/game` would overwrite a
  visitor's token.

### 0026: What a Streak counts, and when a Game counts

A Streak is consecutive WordleX Days with a win on any Track. One number per language
would punish trying a second language. A Game counts as played once it has a Guess.
Otherwise four presses of Play would earn "Four Languages".

### 0027: Signing in carries over today's Games only

Tokens expire at rollover, so there is nothing older to claim. If the Account already
has a Game for that Daily, the Account's Game wins and the other stays anonymous. An Unknown
Word follows its Game, so a word typed before and after signing in counts as one person. A
failure in either step must never block the sign-in.

## The API

### 0006: Two subdomains, with the API inside the game

`wordlex.afiefabd.com` is a static site. `play.wordlex.afiefabd.com` is one server that
renders the game and answers `/api/*`, so the browser never makes a cross-origin call. The
two deploy separately. Cookies that both need are set on `wordlex.afiefabd.com`, so both must
stay under it. Do not widen them to `afiefabd.com`, which would send them to unrelated sites.

Only the game reads the session cookie, but it stays on `wordlex.afiefabd.com` as well, through
`AUTH_COOKIE_DOMAIN`. The old API set it there. If the variable went away, signing out would leave
the old cookie in the browser. Browsers send the older of two cookies first and the sign-in
library reads the first one, so that Player could not sign in again.

The play server is pinned to Singapore. It reaches Postgres through Supavisor in transaction
mode, which cannot keep prepared statements, so the client sets `prepare: false`. A request
never holds two connections: it looks up the session before its transaction opens. Otherwise
enough requests at once would each hold one and wait for another forever.

### 0010: No rate limit on our own routes

The Guess budget already stops anyone guessing the Answer by force. The real gap is
playing once anonymously to learn it, and no rate limit prevents that. If cost becomes a
problem, limit at the edge, because Vercel bills a request that the handler rejects.
Keep any per-IP limit generous: Indonesian carriers put many people behind one address.

better-auth's own limits stay on. They are meant to be stored in the database, because
each server instance otherwise keeps its own count. **That is not configured yet.**

### 0023: One response shape for every endpoint

`error.code` is the contract, and `error.message` may be reworded at any time. The
status code alone is too coarse: a malformed body and a malformed word are both a 400.
Unknown routes, uncaught errors and `/api/health` use the same shape. `POST /api/game` returns
200 even when it creates a Game, so that callers cannot depend on which one happened.

### 0024: Writes carry an Idempotency-Key

After a timeout, a client cannot know whether its Guess was counted. The key makes a
retry safe. It names one intent, so every retry of that intent reuses it.

- **On `POST /api/game` the key is a credential.** Whoever holds it gets the Game token. It
  must be a random uuid. A readable key such as `start:en:5` would hand one Player's
  Game to everyone else on that Track.
- For an anonymous start, a key whose Game already has Guesses is refused with a 422.
- `POST /api/guess` checks the key before the Game's status. Otherwise a retry of the
  winning Guess would answer `GAME_OVER`.
- The same key with a different word is a 422.
- A replay returns the board as it is now, not a copy of the first response.
- An Unknown Word records no key, because it spends no row.

The `verify-play-writes` skill checks these rules in every order that requests can overlap. Run
it before you change them.

### 0025: Google is the only way to sign in

Passwords and magic links need email delivery, and a second provider needs account
linking. Anyone without a Google account can still play anonymously.

A signed-in Player's Game is found by who they are, not by the token they hold.
Deleting an Account needs a session under five minutes old, because signing in again is
the only confirmation available.

better-auth is pinned to 1.7.1. From 1.7.3 it no longer writes `account.issuer`, which is
`NOT NULL` in our tables, so every first sign-in would fail. An upgrade needs a migration that
drops that constraint first.

### 0032: SQL through Effect, and no Drizzle

Queries are SQL in `effect/sql`, on the `@effect/sql-pg` driver. Only Drizzle 1.0 has an Effect
driver, and it refuses to read the migration folder that production was built from. The sign-in
library cannot use that driver either, so Drizzle would have meant a second connection pool.

`pnpm db:migrate` runs the files in `apps/play/migrations` with Effect's own migrator, which
records them in `effect_sql_migrations`. A new migration is a handwritten `NNNN_name.sql` with the
next number.

- **Never edit a file that has run.** The old API applied the first eight with Drizzle, and
  recorded a hash of each. The first `db:migrate` on such a database compares those hashes with
  the files, and records the files as applied instead of running them again. One difference stops
  it before it writes anything.
- `drizzle.__drizzle_migrations` stays in production as the record of what happened. Nothing
  writes to it.
- `kysely` is here for the sign-in library alone, which builds its queries with it. It runs on
  the app's own connections.

### 0033: An assistant plays through `/mcp`, as an anonymous browser

`/mcp` is a public MCP server with three tools, and no sign-in. Each tool sends a request to our own
`/api/*` inside the process, with no session. So the Answer, the Guess budget and every refusal
come from the same code as in a browser, and `/mcp` allows nothing that `curl` did not.

- **The server makes the start key.** A language model repeats uuids it has read, and on starting a
  Game the Idempotency-Key is a credential (0024). Two Players could end up in one Game.
  `get_today` gives out a random key with a signature, and `start_game` refuses any other.
- **A start key** starts one Game per Track per WordleX Day. Sent again before the first Guess, it
  returns the same Game. After that it is refused, as in 0024.
- **`game`** is the Track and the Game token of 0022, passed as an argument because an MCP client has
  no cookies. It plays that one anonymous Game until rollover.
- **The key of a Guess is a hash of the Game and the word.** So the same word sent again is always a
  retry, and never spends a second Guess. A Player cannot repeat a word on purpose here.
- **An assistant's Games are not evidence.** They have no Player, so they add to no Streak and earn
  no Badge. Their Unknown Words and results say what a model knows, not what a speaker knows. Leave
  them out of the queries of 0009 and 0012 with `uuid_extract_version(game.idempotency_key) <> 8`.
  Browsers make version 4.
- **Nothing is remembered between requests**, because the next one can reach another instance.
  Effect serves MCP 2026-07-28 that way. It keeps the clients of older revisions in memory, so
  `McpLive.ts` runs each of their messages as a whole session. In December 2026 the official SDK
  and the MCP Inspector still connect that way by default, so do not drop it yet.

## The interface

### 0014: Two contribution graphs

The profile page gets one thin calendar per language, stacked. Small spaces get a single
calendar shaded by total Games. Do not use hue for the language: it hides mixed days and
fails for colour-blind readers. The graphs are not built yet.

### 0016: One design system, and no colour for a language

Both apps are on `@afiefabd/design`, set up once in `packages/ui`. That package is CSS and plain
files, because Astro and Effect UI have no component format in common. It adds only what the design
system lacks: the three Marks, and `--key` for an unused key of the on-screen keyboard.

The three Marks differ in lightness as well as hue, so they survive greyscale. Keep that, and a
4.5:1 contrast, when you change them.

Languages are told apart by name, written in Tiles, and never by colour. Hues run out as languages
are added, and one of the four we had equalled the `present` Mark. Green and amber only ever mean a
Mark, so a finished Game in the list of Tracks is a check or a cross on a grey cell. The logo has one
colour for the same reason.

### 0028: A share never carries the Answer

No letters and no Answer, in the image or the text, even after rollover. A picture can be
posted a week later. The card is drawn on a canvas with its own fixed colours, because
libraries that turn a page into an image fail without an error. It is drawn when the
result sheet opens, because Safari refuses to share too long after a press.

### 0031: Server state lives in Effect UI queries

The board is never retried or refetched on its own. The Player already has a retry button,
and a board that arrives mid-reveal would replace the Tiles during the animation. Effect UI
refetches when the tab is shown again or the network returns, so a board query must set
`refetchOnVisibility` and `refetchOnConnectivity` to `false`.

A Guess comes back with its board, and a Command of its own, `KeepBoard`, puts that board into
the query. The Command that sends the Guess must not declare the query. Effect UI reads again
every query that a Command declares when it ends without a value for it, and a lost Guess ends
that way.

`GetToday` holds how the Player stands on every Track. `KeepBoard` writes the same Guess into it, so
the list of Tracks is right without a second request. Unlike a board it may refetch on its own,
because nothing in the list is mid-animation.

The last board is saved in the browser as a start for the next visit, never as the truth.
[The saved board](board-offline-cache-design.md) says how.

`layerHttp` builds a page's services once and shares them between requests. So no page may render
anything that belongs to one Player. The board, the list of Tracks and the Account set
`server: false`, and the browser asks for them. To render one Player's data on the server, provide
the services per request with `HtmlServer.renderToHtml` instead.
