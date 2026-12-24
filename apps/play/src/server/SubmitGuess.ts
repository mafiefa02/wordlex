import { score } from "@wordlex/domain/score";
import { guessBudget, type Track } from "@wordlex/domain/track";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { GameOver, IdempotencyKeyReused, MalformedWord, NoGameToken } from "#api/Api";
import { awardBadges } from "#server/Badges";
import { readBoard, type Standing, todaysDaily } from "#server/Daily";
import { gameForRequest, transactAsPlayer } from "#server/Games";

/**
 * Lowercases and strips accents. **This must agree with `fold` in `scripts/build-words.mjs`**,
 * which made the Dictionary's keys. If they differ, real words are recorded as Unknown Words.
 */
const fold = (word: string) =>
  word
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** One submission against today's Daily, in one transaction with the Game locked. */
export const submitGuess = Effect.fn("submitGuess")(function* (
  track: Track,
  word: string,
  key: string,
) {
  const typed = fold(word);
  // A word of the wrong shape never reaches the Dictionary, so the Unknown Words stay clean.
  if (typed.length !== track.length || !/^[a-z]+$/.test(typed)) {
    return yield* Effect.fail(
      MalformedWord.make({ message: `not ${track.length} characters of a-z` }),
    );
  }
  return yield* transactAsPlayer((playerId) => spendGuess(track, typed, key, playerId));
});

const spendGuess = Effect.fn("spendGuess")(function* (
  track: Track,
  typed: string,
  key: string,
  playerId: string | undefined,
) {
  const sql = yield* SqlClient.SqlClient;
  const daily = yield* todaysDaily(track);

  // A Guess never starts a Game. Otherwise a browser that lost its token would silently restart
  // the day (ADR 0022).
  const held = yield* gameForRequest(daily, playerId);
  if (!held) {
    return yield* Effect.fail(
      NoGameToken.make({ message: "no Game on this Track today: press Play to start one" }),
    );
  }

  // Locked until commit, so that two submissions cannot take the same row. Everything below reads
  // the Game as this lock found it.
  const [game] = yield* sql<Standing & { playerId: string | null }>`
    select id, status, player_id as "playerId" from game where id = ${held.id} for update
  `;
  if (!game) return yield* Effect.die("the Game named by a valid token has gone");
  const board = yield* readBoard(daily, game);

  // Before the status, and that order matters. A retry of the winning Guess finds a Game that is
  // over, and `GAME_OVER` would not tell the Player that their Guess had won it (ADR 0024).
  const [already] = yield* sql<{ word: string }>`
    select word from guess where game_id = ${game.id} and idempotency_key = ${key}
  `;
  if (already) {
    return already.word === typed
      ? { outcome: "scored" as const, game: board }
      : yield* Effect.fail(
          IdempotencyKeyReused.make({
            message: `this Idempotency-Key was used for "${already.word}", not "${typed}"`,
          }),
        );
  }

  if (game.status !== "playing") {
    return yield* Effect.fail(GameOver.make({ message: "this Game is over", game: board }));
  }

  const [known] = yield* sql`
    select 1 from word
    where language = ${track.language} and length = ${track.length} and word = ${typed}
      and status = 'active'
  `;
  // The Answer is always a legal Guess. A reviewer can reject the word of a Daily that is already
  // live, and without this nobody could win it (ADR 0019).
  if (!known && typed !== daily.word) {
    // It spends no row, and the unique indexes collapse a repeat, so it needs no key (ADR 0024).
    yield* sql`
      insert into unknown_word_attempt ${sql.insert({
        language: track.language,
        length: track.length,
        word: typed,
        player_id: game.playerId,
        game_id: game.id,
      })}
      on conflict do nothing
    `;
    return { outcome: "unknown_word" as const, word: typed, game: board };
  }

  const position = board.guesses.length + 1;
  yield* sql`
    insert into guess (game_id, position, word, idempotency_key)
    values (${game.id}, ${position}, ${typed}, ${key})
  `;
  const isWon = score(typed, daily.word).every((mark) => mark === "exact");
  const isLast = position === guessBudget(track.length);
  const status = isWon ? "won" : isLast ? "lost" : "playing";
  if (status !== "playing") yield* sql`update game set status = ${status} where id = ${game.id}`;

  // A Game's first Guess makes it count as played, and its last one settles it. Nothing else
  // changes which Badges are earned (ADRs 0011, 0026). An anonymous Game has nobody to award to.
  const canEarn = status !== "playing" || position === 1;
  const badges = canEarn && game.playerId !== null ? yield* awardBadges(game.playerId) : [];

  return {
    outcome: "scored" as const,
    game: yield* readBoard(daily, { id: game.id, status }),
    ...(badges.length > 0 ? { badges } : {}),
  };
});
