import { expect } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient, type SqlError } from "effect/sql";
import { describeApi } from "#server/testing/TestServer";

// The parts of ADR 0019 that live in the migrations, because neither a trigger nor pg_cron can
// call TypeScript. `wordlex_rollover()` is a loop over the picker below, on a schedule.
const refused = <A, R>(statement: Effect.Effect<A, SqlError.SqlError, R>) =>
  Effect.map(Effect.orDie(Effect.flip(statement)), ({ reason }) => String(reason.cause));

const issue = (ahead: number) =>
  Effect.flatMap(
    SqlClient.SqlClient,
    (sql) => sql`select * from wordlex_issue_daily('en', 5, wordlex_day() + ${ahead}::int)`,
  );

describeApi("wordlex_issue_daily", (test) => {
  test("issues one Daily however many times it is called", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* issue(0);
      yield* issue(0);
      expect(yield* sql`select 1 from daily where language = 'en'`).toHaveLength(1);
    }));

  test("starts the next Rotation once the Answer Pool is used up", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      // The pool holds one word, so tomorrow cannot be on today's Rotation.
      yield* issue(0);
      yield* issue(1);
      expect(yield* sql`select rotation from daily where language = 'en' order by day`).toEqual([
        { rotation: 1 },
        { rotation: 2 },
      ]);
    }));

  test("gives no Daily to a Track with no Answer Pool", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`select * from wordlex_issue_daily('id', 6, wordlex_day())`;
      expect(yield* sql`select 1 from daily where language = 'id'`).toHaveLength(0);
    }));
});

describeApi("the freeze trigger", (test) => {
  test("refuses to change a Daily whose day has started", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* issue(0);

      const update = sql`update daily set word = 'creak' where day = wordlex_day()`;
      expect(yield* refused(update)).toMatch(/is live/);
      const remove = sql`delete from daily where day = wordlex_day()`;
      expect(yield* refused(remove)).toMatch(/is live/);
    }));

  test("leaves a future Daily editable, which is where a bad Answer is removed", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* issue(1);
      yield* sql`delete from daily where day = wordlex_day() + 1`;
      expect(yield* sql`select 1 from daily`).toHaveLength(0);
    }));
});
