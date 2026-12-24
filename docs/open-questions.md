# Open questions

Things deliberately left undecided, work that must happen before launch, and work we have consciously chosen to do after it. Decisions that *are* made live in `docs/decisions.md`; vocabulary lives in `CONTEXT.md`.

## Deferred by choice

**What a Difficulty is.** The word-length axis is settled (it is part of a Track). Difficulty is a separate axis and is still undefined. Three readings were on the table — a rules ladder applied to the same word, a smaller guess budget, or harder words drawn from a different slice of the pool. Only the third multiplies Answer Pool consumption, which matters because Sundanese 5-letter has about a year of runway.

**Whether starting a Game needs a challenge in front of it.** `POST /game`
(ADR 0022) is deliberately ungated. A script can therefore start anonymous Games at
will, one extra request each, and ADR 0009 weights its Candidate review queue by how many
distinct people typed a word — counted per Game where the Player is unknown. So that weight
is forgeable, which is a gap in ADR 0009's reasoning rather than something the schema
catches. ADR 0022's `player_id is null` flag makes the forgeable half *visible*, which is
what lets a reviewer exclude it, but it does not make it trustworthy. ADR 0010
declined rate limiting while reasoning about the guess endpoint and about
learning the Answer; this is a different attack it did not consider. Only a
challenge (Turnstile or similar) actually stops it — per-IP limits hit Indonesian
carrier NAT first, which ADR 0010 warns about by name. Left open on purpose:
at zero traffic there is no way to tell a script from a launch. The split into
its own endpoint is what makes gating cheap when it is time.

## Launch gates

None left that are about words. `scripts/build-words.mjs` is back and `data/words.csv` is committed: 182,505 Dictionary rows across the twelve Tracks, of which 10,615 are answerable. After the proper-noun filter, the English blocklist, LDNOOBW, drops 28 further words.

One measurement to keep in view: the filters leave Sundanese 5-letter with 410 answerable words, so that Track starts repeating after about thirteen months. Nothing breaks — an exhausted pool starts again as the next Rotation (ADR 0019) — but see "Answer Pool runway" below.

Every word-*quality* step is still either mechanical or deferred — see ADR 0004.

## Deliberately after launch

**Reviewing the Answer Pools.** All four languages, unreviewed at launch, cleaned from play data instead — ADR 0012 records the risk and the two signals we will use. The review files were generated once — 2,638 Indonesian words and 17 Sundanese/Javanese ones, in a delete-what-is-fine format — and then taken back out of the repo along with the script that builds them. Both are in commit `ba775eb` if the review ever happens, and the script refetches its sources from scratch. The Sundanese and Javanese pools have been rebuilt since, so their old review file no longer applies.

**Profanity in Indonesian, Sundanese and Javanese.** No public blocklist exists for any of the three (ADR 0004). Sundanese and Javanese have a short handwritten one, which no speaker has reviewed. Indonesian has none, so its Answer Pool still contains insults. English is covered mechanically by LDNOOBW. This rides along with the pool review above.

**Which error tracker, if any.** Everything is logged as structured JSON to stdout and the
platform collects it. Nothing alerts. Choosing Sentry or anything like it means sending errors — which carry request paths
and sometimes cookies — to a third party, so it is a decision to take deliberately rather than
a default to reach for at zero traffic.

**Reading the Candidate queue.** ADR 0009 records Unknown Words from day one. Reading them can wait for an admin UI; the data accumulates either way, and nothing is lost by looking late.

**Showing an Account what it has earned.** Signing in now lives in `apps/play` and nowhere
else — the header reads `GET /me` for a name and an avatar, and that is all it reads. The rest
of what the API already answers is still uncalled: `GET /me/history` has no contribution graph
to draw (ADR 0014), `POST /me/badges/seen` has no Badge toast to dismiss, and the Streak and
Badges `GET /me` returns are thrown away. There is no profile screen for any of it to live on.

**Answer Pool runway.** Sundanese 5-letter has roughly thirteen months, so there is time before anyone needs a way to see this.

**Where better-auth keeps its rate-limit counts.** ADR 0010 wants them in the database. Nothing
configures that today, so each server instance counts on its own.

## Assumptions worth revisiting

**The landing page cannot promise instant play.** With Daily-only, a visitor who clicks "Play" gets exactly one game and then waits until tomorrow. The landing page has to sell the ritual rather than the immediacy.
