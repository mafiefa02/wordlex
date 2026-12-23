import { wordlexDay } from "@wordlex/domain/day";
import { DateTime, Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { SqlClient } from "effect/sql";
import { Api, DatabaseUnavailable } from "#api/Api";

/** Answers only while the database does, because an uptime monitor believes what this says. */
export const HealthLive = HttpApiBuilder.group(Api, "health", (handlers) =>
  handlers.handle(
    "check",
    Effect.fnUntraced(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`select 1`.pipe(
        Effect.tapError((error) => Effect.logError("the database is not answering", error)),
        Effect.mapError(() =>
          DatabaseUnavailable.make({ message: "the database is not answering" }),
        ),
      );
      const now = yield* DateTime.nowAsDate;
      return { data: { ok: true as const, day: wordlexDay(now) } };
    }),
  ),
);
