import { wordlexDay } from "@wordlex/domain/day";
import { type Track, TRACKS } from "@wordlex/domain/track";
import { DateTime, Effect } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { SqlClient } from "effect/sql";
import { Api, type Board } from "#api/Api";
import { readBoard, todaysDaily } from "#server/Daily";
import { gameForRequest, transactAsPlayer } from "#server/Games";
import { GameTokens } from "#server/GameTokens";

const trackKey = ({ language, length }: Track) => `${language}-${length}`;

/**
 * Every Game this request has today, in one query. Its two halves follow the same rules as
 * `gameForRequest`.
 */
const todaysGames = Effect.fn("todaysGames")(function* (playerId: string | undefined) {
  const sql = yield* SqlClient.SqlClient;
  const { cookies } = yield* HttpServerRequest.HttpServerRequest;
  const held =
    playerId === undefined
      ? yield* Effect.flatMap(GameTokens, (tokens) => tokens.allHeld(cookies))
      : [];
  if (playerId === undefined && held.length === 0) return [];

  return yield* sql<Track & { status: Board["status"]; guesses: number }>`
    select d.language, d.length, g.status,
      (select count(*)::int from guess where guess.game_id = g.id) as guesses
    from game g join daily d on d.id = g.daily_id
    where d.day = wordlex_day() and ${
      playerId === undefined
        ? sql`${sql.in("g.id", held)} and g.player_id is null`
        : sql`g.player_id = ${playerId}`
    }
  `;
});

const today = Effect.fn("today")(function* (playerId: string | undefined) {
  const sql = yield* SqlClient.SqlClient;
  const tracks = sql.csv(TRACKS.map(({ language, length }) => sql`(${language}, ${length})`));
  yield* sql`
    select 1 from (values ${tracks}) as t(language, length),
      wordlex_issue_daily(t.language::text, t.length::int, wordlex_day())
  `;
  const issued = yield* sql<Track & { day: string }>`
    select day, language, length from daily where day = wordlex_day()
  `;
  const available = new Set(issued.map(trackKey));
  const games = yield* todaysGames(playerId);

  return {
    // From the rows just issued, so that it agrees with them about the 00:00 WIB boundary.
    day: issued[0]?.day ?? wordlexDay(yield* DateTime.nowAsDate),
    tracks: TRACKS.map((track) => {
      const game = games.find((it) => trackKey(it) === trackKey(track));
      return {
        language: track.language,
        length: track.length,
        available: available.has(trackKey(track)),
        status: game?.status ?? "playing",
        guesses: game?.guesses ?? 0,
      };
    }),
  };
});

const board = Effect.fn("board")(function* (track: Track, playerId: string | undefined) {
  const daily = yield* todaysDaily(track);
  const game = yield* gameForRequest(daily, playerId);
  return yield* readBoard(daily, game);
});

/** Reads. They create no Game, but they do issue a missing Daily (ADR 0019). */
export const DailyLive = HttpApiBuilder.group(Api, "daily", (handlers) =>
  handlers
    .handle("today", () => Effect.map(transactAsPlayer(today), (data) => ({ data })))
    .handle("board", ({ params }) =>
      Effect.map(
        transactAsPlayer((playerId) => board(params, playerId)),
        (game) => ({ data: { game } }),
      ),
    ),
);
