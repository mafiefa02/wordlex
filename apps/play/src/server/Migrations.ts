import { PgMigrator } from "@effect/sql-pg";
import { Array, Effect, FileSystem, Path, Schema } from "effect";
import { Digest } from "effect/crypto";
import { Migrator, SqlClient } from "effect/sql";

/** One `NNNN_name.sql` file in `migrations/`. */
type Migration = { id: number; name: string; file: string; sql: string; hash: string };

/** The migrations that the old API's tool applied are not the files we have. */
class HistoryMismatch extends Schema.TaggedError<HistoryMismatch>()("HistoryMismatch", {
  file: Schema.String,
  message: Schema.String,
}) {}

const readMigrations = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const digest = yield* Digest.Digest;
  const folder = yield* path.fromFileUrl(new URL("../../migrations", import.meta.url));
  const files = (yield* fs.readDirectory(folder)).filter((file) => /^\d+_.+\.sql$/.test(file));

  return yield* Effect.forEach(files.toSorted(), (file) =>
    Effect.gen(function* () {
      const bytes = yield* fs.readFile(path.join(folder, file));
      return {
        id: Number.parseInt(file, 10),
        name: file.replace(/^\d+_|\.sql$/g, ""),
        file,
        sql: new TextDecoder().decode(bytes),
        hash: yield* digest.digestHex(Digest.sha256, bytes),
      } satisfies Migration;
    }),
  );
});

/**
 * Runs a whole file. The client sends one statement at a time, and only Postgres can split a file
 * safely, because function bodies contain semicolons. `execute` takes the whole text.
 */
export const execute = Effect.fnUntraced(function* (text: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    create or replace function pg_temp.run_migration(migration text) returns void
    language plpgsql as 'begin execute migration; end'
  `;
  yield* sql`select pg_temp.run_migration(${text})`;
});

const loaderOf = (migrations: ReadonlyArray<Migration>): Migrator.Loader =>
  Effect.succeed(
    migrations.map(({ id, name, sql }) => [id, name, Effect.succeed(execute(sql))] as const),
  );

const exists = Effect.fnUntraced(function* (table: string) {
  const sql = yield* SqlClient.SqlClient;
  const found = yield* sql`select 1 where to_regclass(${table}) is not null`;
  return found.length > 0;
});

/** The files whose hashes the old tool recorded. It fails if any recorded one is not our file. */
const adoptable = Effect.fnUntraced(function* (migrations: ReadonlyArray<Migration>) {
  if (!(yield* exists("drizzle.__drizzle_migrations"))) return [];
  const sql = yield* SqlClient.SqlClient;
  const recorded = yield* sql<{ hash: string }>`
    select hash from drizzle.__drizzle_migrations order by created_at, id
  `;
  return yield* Effect.forEach(recorded, ({ hash }, index) => {
    const migration = migrations[index];
    if (migration?.hash === hash) return Effect.succeed(migration);
    const file = migration?.file ?? `migration ${index + 1}`;
    return new HistoryMismatch({
      file,
      message: `${file} is not what this database ran. It recorded the hash ${hash}, and the file has ${migration?.hash ?? "no counterpart"}. Nothing was changed.`,
    });
  });
});

/**
 * What `migrate` would do. It only reads.
 *
 * `adopt` is the history of a database that the old API migrated with Drizzle. Those files ran
 * there already, so they are recorded as applied and never run again.
 */
export const plan = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const migrations = yield* readMigrations;
  const applied = (yield* exists("effect_sql_migrations"))
    ? yield* sql<{ id: number }>`select migration_id as id from effect_sql_migrations`
    : [];
  const adopt = applied.length === 0 ? yield* adoptable(migrations) : [];
  // The migrator runs every file after the last one that is recorded.
  const last = Math.max(-1, ...applied.map(({ id }) => id), ...adopt.map(({ id }) => id));
  return { migrations, adopt, apply: migrations.filter(({ id }) => id > last) };
});

/** Brings the database up to date. Running it again changes nothing. */
export const migrate = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const { migrations, adopt } = yield* plan;

  if (Array.isReadonlyArrayNonEmpty(adopt)) {
    // With nothing to load, the migrator only creates its table.
    yield* PgMigrator.run({ loader: Effect.succeed([]) });
    const rows = Array.map(adopt, ({ id, name }) => ({ migration_id: id, name }));
    yield* sql.withTransaction(
      Effect.gen(function* () {
        // Two runs at once: the second one waits here, and then finds the first one's rows.
        yield* sql`lock table effect_sql_migrations in access exclusive mode`;
        const [first] = yield* sql`select 1 from effect_sql_migrations limit 1`;
        if (!first) yield* sql`insert into effect_sql_migrations ${sql.insert(rows)}`;
      }),
    );
  }
  yield* PgMigrator.run({ loader: loaderOf(migrations) });
});
