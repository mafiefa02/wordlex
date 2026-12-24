import { expect, layer } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { execute, migrate, plan } from "#server/Migrations";
import { emptyDatabase, TestDatabase } from "#server/testing/TestServer";

/**
 * What production recorded: the SHA-256 of each file as Drizzle ran it. If one of these stops
 * matching, someone edited a migration that has already run.
 */
const RECORDED = [
  "a6b2583e2e70079a9c0ba566e2ef60064cfe7a3eb6df7237c2fa9b6b652377cb",
  "a72ba5a96692bdd954c4b5a60bd3b58c7c651f8f78c6829c351ea8f525caf01f",
  "a765fd5e92772c94eb7f6e0989c84c202297b16343b7063951cf4359137b6897",
  "b49a2721ef1da6efc3a4930d6deb0ff86150ab88c8ba69f852c4b054147cc143",
  "95787e4f336a0e6b89eb1da313c8249e2c3b1c7156623e57ad70cd2071834567",
  "92d26be4f6a3b9efaa7bf5c37a7287491a2854f8536442587ee8cbf42069bfcd",
  "57f5fcf6a8985f2890d8fc9462bed026613bc754a8d3b4663e7e41705960ac0f",
  "34db61ed7d6bb796f7579578232078a057ff8684e8e2dfa783cbed03401abf5b",
];

const files = (migrations: ReadonlyArray<{ file: string }>) => migrations.map(({ file }) => file);

const query = (text: string) => Effect.flatMap(SqlClient.SqlClient, (sql) => sql.unsafe(text));

/** Everything a schema-only port would lose, and a hash of every column. */
const inventory = Effect.gen(function* () {
  return {
    functions: yield* query(
      `select proname as name, prosrc as body from pg_proc
       where pronamespace = 'public'::regnamespace order by 1`,
    ),
    triggers: yield* query(
      `select tgname as name, tgrelid::regclass::text as "table" from pg_trigger
       where not tgisinternal and tgrelid in ('daily'::regclass, 'word'::regclass) order by 1`,
    ),
    badges: yield* query(`select id from badge order by id`),
    jobs: yield* query(`select jobname, schedule, command from cron.job`),
  };
});

const recorded = query("select migration_id as id, name from effect_sql_migrations order by 1");
const drizzleRows = query("select * from drizzle.__drizzle_migrations order by id");

/** The database as the old API left it: its migrations run, and Drizzle's record of them. */
const migratedByDrizzle = Effect.fnUntraced(function* (hashes: ReadonlyArray<string>) {
  const sql = yield* SqlClient.SqlClient;
  yield* emptyDatabase;
  const { migrations } = yield* plan;
  yield* sql.withTransaction(
    Effect.forEach(migrations.slice(0, hashes.length), ({ sql: text }) => execute(text)),
  );
  yield* sql`create schema drizzle`;
  yield* sql`
    create table drizzle.__drizzle_migrations (
      id serial primary key, hash text not null, created_at bigint
    )
  `;
  yield* sql`
    insert into drizzle.__drizzle_migrations (hash, created_at)
    select hash, 1787820226698 + position
    from unnest(${hashes}::text[]) with ordinality as t(hash, position) order by position
  `;
});

layer(TestDatabase, { timeout: "2 minutes", excludeTestServices: true })("migrate", (it) => {
  it.effect("takes an empty database all the way, with what only SQL can express", () =>
    Effect.gen(function* () {
      yield* emptyDatabase;
      const before = yield* plan;
      expect(before.adopt).toEqual([]);
      expect(before.apply).toEqual(before.migrations);
      // Planning only reads. It does not even create the migrator's table.
      expect(yield* query("select 1 from pg_tables where schemaname = 'public'")).toEqual([]);

      yield* migrate;

      const { functions, triggers, badges, jobs } = yield* inventory;
      expect(functions).toMatchObject([
        { name: "wordlex_daily_is_frozen" },
        { name: "wordlex_day" },
        { name: "wordlex_issue_daily" },
        { name: "wordlex_rollover" },
        { name: "wordlex_word_reviewed" },
      ]);
      expect(triggers).toEqual([
        { name: "daily_frozen", table: "daily" },
        { name: "word_reviewed", table: "word" },
      ]);
      expect(badges).toHaveLength(12);
      expect(jobs).toEqual([
        {
          jobname: "wordlex-rollover",
          schedule: "0 17 * * *",
          command: "SELECT wordlex_rollover()",
        },
      ]);
      expect(yield* recorded).toEqual(before.migrations.map(({ id, name }) => ({ id, name })));
    }),
  );

  it.effect("does nothing the second time", () =>
    Effect.gen(function* () {
      yield* emptyDatabase;
      yield* migrate;
      const first = [yield* inventory, yield* query("select * from effect_sql_migrations")];

      const { adopt, apply } = yield* plan;
      expect([adopt, apply]).toEqual([[], []]);
      yield* migrate;

      const second = [yield* inventory, yield* query("select * from effect_sql_migrations")];
      expect(second).toEqual(first);
    }),
  );

  it.effect("adopts what Drizzle ran in production, and runs none of it again", () =>
    Effect.gen(function* () {
      yield* migratedByDrizzle(RECORDED);
      const before = yield* drizzleRows;

      const { adopt, apply, migrations } = yield* plan;
      expect(files(adopt)).toEqual(files(migrations.slice(0, RECORDED.length)));
      expect(files(apply)).toEqual(files(migrations.slice(RECORDED.length)));

      // Run by hand twice at once, as if two people did it.
      yield* Effect.all([migrate, migrate], { concurrency: "unbounded" });

      // Running an adopted file again would have failed: its tables exist.
      expect(yield* recorded).toEqual(migrations.map(({ id, name }) => ({ id, name })));
      expect(yield* drizzleRows).toEqual(before);
    }),
  );

  it.effect("runs only what Drizzle had not reached yet", () =>
    Effect.gen(function* () {
      yield* migratedByDrizzle(RECORDED.slice(0, 7));
      const { adopt, apply, migrations } = yield* plan;
      expect(adopt).toHaveLength(7);
      expect(files(apply)[0]).toBe("0007_badge_definitions.sql");

      yield* migrate;
      expect(yield* recorded).toHaveLength(migrations.length);
    }),
  );

  it.effect("stops when a file is not the one that Drizzle ran, and records nothing", () =>
    Effect.gen(function* () {
      yield* migratedByDrizzle(RECORDED.with(3, "0".repeat(64)));
      const before = yield* drizzleRows;

      const refusal = yield* Effect.flip(migrate);
      expect(refusal).toMatchObject({ _tag: "HistoryMismatch", file: "0003_wise_bishop.sql" });

      const table = yield* query("select to_regclass('effect_sql_migrations') is null as missing");
      expect(table).toEqual([{ missing: true }]);
      expect(yield* drizzleRows).toEqual(before);
    }),
  );
});
