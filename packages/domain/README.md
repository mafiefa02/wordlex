# @wordlex/domain

The words from `CONTEXT.md` as types and functions: `Track`, `Mark`, `Language`,
the guess budget, the WordleX Day, and `score`, which turns a Guess and an Answer
into one Mark per Tile.

There is no build step and no root export. Import the source by subpath, such as
`@wordlex/domain/day`.

The day maths exists here once on purpose. A second copy that disagreed about the
00:00 WIB rollover (ADR 0005) would be a correctness bug, not a style problem. `score`
is the other delicate one: exact matches consume the Answer letter they matched before
anything can be `present`, and that ordering is where this game's bugs live.
