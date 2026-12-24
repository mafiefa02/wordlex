import type { WordlexDay } from "@wordlex/domain/day";
import { score } from "@wordlex/domain/score";
import type { Language, Length, Track } from "@wordlex/domain/track";
import { Effect } from "effect";
import { SqlClient, type SqlError } from "effect/sql";
import { type Board, TrackUnavailable } from "#api/Api";

type Daily = {
  id: string;
  day: WordlexDay;
  language: Language;
  length: Length;
  /** The Answer, folded to a-z. `score` compares against this. */
  word: string;
};

/** A Game as far as a board needs it. */
export type Standing = { id: string; status: Board["status"] };

/**
 * Issues today's Daily if the rollover job somehow did not, then reads it (ADR 0019). Both halves
 * take the day from `wordlex_day()`, so they cannot disagree about the 00:00 WIB boundary.
 */
export const todaysDaily = Effect.fn("todaysDaily")(function* ({ language, length }: Track) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`select 1 from wordlex_issue_daily(${language}, ${length}, wordlex_day())`;
  const [today] = yield* sql<Daily>`
    select id, day, language, length, word from daily
    where language = ${language} and length = ${length} and day = wordlex_day()
  `;
  return (
    today ??
    (yield* Effect.fail(
      TrackUnavailable.make({
        message: `no Daily for ${language}-${length}: that Track has no Answer Pool`,
      }),
    ))
  );
});

/** What a Player sees. Marks are scored on the way out, never stored (ADR 0008). */
export const readBoard = Effect.fn("readBoard")(function* (
  today: Daily,
  game: Standing | undefined,
): Effect.fn.Return<Board, SqlError.SqlError, SqlClient.SqlClient> {
  if (game === undefined) return { day: today.day, status: "playing", guesses: [] };

  const sql = yield* SqlClient.SqlClient;
  const guesses = yield* sql<{ word: string }>`
    select word from guess where game_id = ${game.id} order by position
  `;
  const board = {
    day: today.day,
    status: game.status,
    guesses: guesses.map(({ word }) => ({ word, marks: score(word, today.word) })),
  };
  if (game.status === "playing") return board;

  // The Player sees `manéh`, not the folded `maneh` that Guesses are scored against (ADR 0004).
  const [answer] = yield* sql<{ display: string }>`
    select display from word
    where language = ${today.language} and length = ${today.length} and word = ${today.word}
  `;
  return { ...board, answer: answer?.display ?? today.word };
});
