import type { Track } from "@wordlex/domain/track";
import { Effect } from "effect";
import { HttpServerRequest } from "effect/http";
import { SqlClient } from "effect/sql";
import { Auth } from "#server/Auth";
import type { Standing } from "#server/Daily";
import { transact } from "#server/Database";
import { GameTokens } from "#server/GameTokens";
import { playerFor } from "#server/Players";

/**
 * Runs a request's work in one transaction, as the Player who sent it. The id is undefined for
 * anonymous play.
 *
 * The Account is looked up first, because that takes a connection of its own. A request that did
 * it inside the transaction would hold one connection while it waited for another, and enough of
 * them at once would each wait for the rest forever.
 */
export const transactAsPlayer = Effect.fn("transactAsPlayer")(function* <A, E, R>(
  work: (playerId: string | undefined) => Effect.Effect<A, E, R>,
) {
  const { account } = yield* Auth;
  const signedIn = yield* account;
  return yield* transact(
    Effect.gen(function* () {
      return yield* work(signedIn && (yield* playerFor(signedIn.id)));
    }),
  );
});

/**
 * The Game this request has on a Daily. Every route asks this one function, so that no two of
 * them can disagree.
 *
 * Signed in, the Game is found by who they are, so a device without a token still shows it
 * (ADR 0025). Anonymously the token is the only claim there is. It never opens a Game that belongs
 * to a Player, because signing out leaves tokens behind (ADR 0022).
 */
export const gameForRequest = Effect.fn("gameForRequest")(function* (
  daily: Track & { id: string },
  playerId: string | undefined,
) {
  const sql = yield* SqlClient.SqlClient;
  if (playerId !== undefined) {
    const [mine] = yield* sql<Standing>`
      select id, status from game where player_id = ${playerId} and daily_id = ${daily.id}
    `;
    return mine;
  }

  const { cookies } = yield* HttpServerRequest.HttpServerRequest;
  const gameId = yield* Effect.flatMap(GameTokens, (tokens) => tokens.held(cookies, daily));
  if (gameId === undefined) return undefined;
  const [held] = yield* sql<Standing>`
    select id, status from game
    where id = ${gameId} and daily_id = ${daily.id} and player_id is null
  `;
  return held;
});
