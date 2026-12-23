import type { Track } from "@wordlex/domain/track";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { IdempotencyKeyReused } from "#api/Api";
import { readBoard, type Standing, todaysDaily } from "#server/Daily";
import { gameForRequest, transactAsPlayer } from "#server/Games";
import { GameTokens } from "#server/GameTokens";

const reused = (message: string) => Effect.fail(IdempotencyKeyReused.make({ message }));

/**
 * Creates the Game that a key names, or finds the one it already named (ADR 0024).
 *
 * The insert is the claim. Two starts that arrive together have no cookie and no row to lock, so
 * only a unique constraint can pick the winner, and reading first would let both insert. Postgres
 * makes the loser wait for the winner to commit, so the row it lost to is readable afterwards.
 */
const claimGame = Effect.fn("claimGame")(function* (
  dailyId: string,
  key: string,
  playerId: string | undefined,
) {
  const sql = yield* SqlClient.SqlClient;
  // No conflict target, because a signed-in Player can hit either constraint: the key's, from a
  // double press, and `game_player_daily_key`, from two presses with different keys.
  const [started] = yield* sql<Standing>`
    insert into game (daily_id, idempotency_key, player_id)
    values (${dailyId}, ${key}, ${playerId ?? null})
    on conflict do nothing
    returning id, status
  `;
  if (started) return started;

  if (playerId !== undefined) {
    const [mine] = yield* sql<Standing>`
      select id, status from game where player_id = ${playerId} and daily_id = ${dailyId}
    `;
    return mine ?? (yield* reused("this Idempotency-Key names another Player's Game"));
  }

  const [named] = yield* sql<Standing & { played: boolean }>`
    select id, status, exists (select 1 from guess where guess.game_id = game.id) as played
    from game where daily_id = ${dailyId} and idempotency_key = ${key}
  `;
  if (!named)
    return yield* Effect.die("an Idempotency-Key claimed no Game and conflicted with none");
  // Handing back the Game hands back its token, so a leaked key would be a Game to take over. A
  // real retry has played nothing: it never got the token that a Guess needs.
  return named.played
    ? yield* reused("this Idempotency-Key names a Game that is already being played")
    : named;
});

const startOrResume = Effect.fn("startOrResume")(function* (
  track: Track,
  key: string,
  playerId: string | undefined,
) {
  const daily = yield* todaysDaily(track);
  const resumed = yield* gameForRequest(daily, playerId);
  const game = resumed ?? (yield* claimGame(daily.id, key, playerId));
  return {
    daily,
    gameId: game.id,
    board: yield* readBoard(daily, game),
    // An anonymous Game that was resumed was found by the token this browser already has.
    needsToken: resumed === undefined || playerId !== undefined,
  };
});

/**
 * Pressing Play. The only thing that creates a Game (ADR 0022). Pressing it again resumes the
 * same Game.
 */
export const startGame = Effect.fn("startGame")(function* (track: Track, key: string) {
  const { daily, gameId, board, needsToken } = yield* transactAsPlayer((playerId) =>
    startOrResume(track, key, playerId),
  );
  if (needsToken) yield* Effect.flatMap(GameTokens, (tokens) => tokens.give(daily, gameId));
  return board;
});
