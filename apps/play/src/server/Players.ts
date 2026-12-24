import { Effect } from "effect";
import { SqlClient } from "effect/sql";

/**
 * The Player of an Account, minted the first time it is seen (ADR 0025). Everything a Player owns
 * points at this row, never at the sign-in library's `user`.
 *
 * It reads first, because all but the first request of an Account find a row. Two first requests
 * can both read nothing, and then the unique `account_id` picks the winner.
 */
export const playerFor = Effect.fn("playerFor")(function* (accountId: string) {
  const sql = yield* SqlClient.SqlClient;
  const read = sql<{ id: string }>`select id from player where account_id = ${accountId}`;

  const [found] = yield* read;
  if (found) return found.id;

  const [minted] = yield* sql<{ id: string }>`
    insert into player (account_id) values (${accountId})
    on conflict (account_id) do nothing
    returning id
  `;
  if (minted) return minted.id;

  const [raced] = yield* read;
  return raced ? raced.id : yield* Effect.die(`no Player for Account ${accountId} after minting`);
});

/**
 * Moves the anonymous Games this browser holds tokens for to a Player: today's only, and only on
 * a Daily the Player has no Game on (ADR 0027). A Game brings its Unknown Words with it.
 */
export const claimTodaysGames = Effect.fn("claimTodaysGames")(function* (
  playerId: string,
  gameIds: ReadonlyArray<string>,
) {
  if (gameIds.length === 0) return [];
  const sql = yield* SqlClient.SqlClient;
  const claimed = yield* sql<{ id: string }>`
    update game set player_id = ${playerId}
    where ${sql.in("id", gameIds)}
      and player_id is null
      and exists (select 1 from daily d where d.id = game.daily_id and d.day = wordlex_day())
      and not exists (
        select 1 from game other
        where other.player_id = ${playerId} and other.daily_id = game.daily_id
      )
    returning id
  `;
  return claimed.map(({ id }) => id);
});
