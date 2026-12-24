import { type WordlexDay, wordlexDay } from "@wordlex/domain/day";
import { streak } from "@wordlex/domain/streak";
import type { Language } from "@wordlex/domain/track";
import { DateTime, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { SqlClient } from "effect/sql";
import { Api, NotSignedIn } from "#api/Api";
import { type Account, Auth } from "#server/Auth";
import { BADGES, playerHistory } from "#server/Badges";
import { transact } from "#server/Database";
import { playerFor } from "#server/Players";

type SignedIn = { account: Account; playerId: string };

/** The Account is looked up before the transaction opens. See `transactAsPlayer`. */
const transactSignedIn = Effect.fn("transactSignedIn")(function* <A, E, R>(
  work: (signedIn: SignedIn) => Effect.Effect<A, E, R>,
) {
  const account = yield* Effect.flatMap(Auth, (auth) => auth.account);
  if (!account) {
    return yield* Effect.fail(NotSignedIn.make({ message: "nobody is signed in" }));
  }
  return yield* transact(
    Effect.flatMap(playerFor(account.id), (playerId) => work({ account, playerId })),
  );
});

/** Every number here is read from Game rows, never from a stored counter (ADR 0008). */
const profile = Effect.fn("profile")(function* ({ account, playerId }: SignedIn) {
  const history = yield* playerHistory(playerId);
  const sql = yield* SqlClient.SqlClient;
  const awards = yield* sql<{ badge: string; awardedAt: Date; seenAt: Date | null }>`
    select badge, created_at as "awardedAt", seen_at as "seenAt" from badge_award
    where player_id = ${playerId}
    order by created_at, badge
  `;
  return {
    player: { id: playerId },
    account: { name: account.name, email: account.email, image: account.image ?? null },
    streak: streak(
      history.filter(({ won }) => won).map(({ day }) => day),
      wordlexDay(yield* DateTime.nowAsDate),
    ),
    badges: awards.flatMap(({ badge, awardedAt, seenAt }) =>
      // None for a Badge that has since been retired.
      BADGES.filter(({ id }) => id === badge).map(({ id, name, description }) => ({
        id,
        name,
        description,
        awardedAt: awardedAt.toISOString(),
        seenAt: seenAt?.toISOString() ?? null,
      })),
    ),
  };
});

const history = Effect.fn("history")(function* ({ playerId }: SignedIn) {
  const games = yield* playerHistory(playerId);
  // `playerHistory` is oldest first, and a Map keeps that order.
  const days = new Map<WordlexDay, Partial<Record<Language, number>>>();
  for (const { day, language, guesses } of games) {
    if (guesses === 0) continue;
    const counts = days.get(day) ?? {};
    counts[language] = (counts[language] ?? 0) + 1;
    days.set(day, counts);
  }
  return { days: [...days].map(([day, counts]) => ({ day, counts })) };
});

/** It takes no `Idempotency-Key`, because the second call finds nothing to change (ADR 0024). */
const markBadgesSeen = Effect.fn("markBadgesSeen")(function* ({ playerId }: SignedIn) {
  const sql = yield* SqlClient.SqlClient;
  const marked = yield* sql`
    update badge_award set seen_at = now()
    where player_id = ${playerId} and seen_at is null
    returning badge
  `;
  return { seen: marked.length };
});

export const MeLive = HttpApiBuilder.group(Api, "me", (handlers) =>
  handlers
    .handle("profile", () => Effect.map(transactSignedIn(profile), (data) => ({ data })))
    .handle("history", () => Effect.map(transactSignedIn(history), (data) => ({ data })))
    .handle("markBadgesSeen", () =>
      Effect.map(transactSignedIn(markBadgesSeen), (data) => ({ data })),
    ),
);
