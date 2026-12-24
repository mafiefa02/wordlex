import { expect } from "@effect/vitest";
import { TRACKS } from "@wordlex/domain/track";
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

  // Two issuers cannot see each other's word until they commit, so only the unique constraint can
  // stop the second one from picking it too.
  test("never gives two days of a Rotation one word, even when issued at once", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const slowly = sql.withTransaction(Effect.andThen(issue(0), sql`select pg_sleep(0.3)`));
      yield* Effect.all([slowly, Effect.delay(issue(1), "100 millis")], {
        concurrency: "unbounded",
      });
      expect(yield* sql`select word, rotation from daily order by day`).toEqual([
        { word: "steal", rotation: 1 },
        { word: "steal", rotation: 2 },
      ]);
    }));

  test("ends when the last word leaves the Answer Pool while it waits for it", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const takeAndRetire = Effect.gen(function* () {
        yield* issue(0);
        yield* sql`select pg_sleep(0.3)`;
        yield* sql`update word set in_answer_pool = false where language = 'en'`;
      });
      const waiting = Effect.andThen(sql`set local statement_timeout = '2s'`, issue(1));
      yield* Effect.all(
        [
          sql.withTransaction(takeAndRetire),
          Effect.delay(sql.withTransaction(waiting), "100 millis"),
        ],
        { concurrency: "unbounded" },
      );
      expect(yield* sql`select 1 from daily where language = 'en'`).toHaveLength(1);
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

const reviewed = (word: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [row] = yield* sql<{ reviewed: boolean }>`
      select reviewed_at is not null as reviewed from word where word = ${word}
    `;
    return row?.reviewed;
  });

/** What `scripts/seed-words.ts` does before it writes. */
const asSeed = <A, E, R>(write: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql.withTransaction(
      Effect.andThen(sql`set local wordlex.seeding = 'on'`, Effect.orDie(write)),
    );
  });

describeApi("the review trigger", (test) => {
  test("marks a word that a person added, so that the seed leaves it alone", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const add = (word: string) =>
        sql`insert into word ${sql.insert({ language: "en", length: 5, word, display: word })}`;
      yield* add("added");
      yield* asSeed(add("seeds"));
      expect([yield* reviewed("added"), yield* reviewed("seeds")]).toEqual([true, false]);
    }));

  test("marks a word that a person changed or wrote a note on", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* asSeed(sql`update word set reviewed_at = null`);
      yield* asSeed(sql`update word set display = 'Creak' where word = 'creak'`);
      expect(yield* reviewed("creak")).toBe(false);
      yield* sql`update word set display = 'créak' where word = 'creak'`;
      expect(yield* reviewed("creak")).toBe(true);
      yield* sql`update word set word = 'humib' where word = 'humid'`;
      expect(yield* reviewed("humib")).toBe(true);
      yield* sql`update word set review_note = 'a real word' where word = 'sells'`;
      expect(yield* reviewed("sells")).toBe(true);
    }));
});

const addTo = (table: "word" | "daily", track: { language: string; length: number }) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const word = "z".repeat(track.length);
    const rest = table === "word" ? { display: word } : { day: "2999-01-01" };
    yield* sql`insert into ${sql(table)} ${sql.insert({ ...track, word, ...rest })}`;
  });

describeApi("the Track rule", (test) => {
  test("takes the twelve Tracks of the domain, and no others", () =>
    Effect.gen(function* () {
      for (const table of ["word", "daily"] as const) {
        yield* Effect.forEach(TRACKS, (track) => addTo(table, track));
        expect(yield* refused(addTo(table, { language: "sn", length: 5 }))).toMatch(
          /_track_exists/,
        );
        expect(yield* refused(addTo(table, { language: "en", length: 9 }))).toMatch(
          /_track_exists/,
        );
      }
    }));
});
