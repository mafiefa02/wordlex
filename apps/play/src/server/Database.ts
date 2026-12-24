import { PgClient } from "@effect/sql-pg";
import { Config, Effect, Redacted } from "effect";
import { SqlClient, SqlError } from "effect/sql";

/**
 * How to reach the database that a variable names.
 *
 * `sslmode=require` encrypts without checking who signed the certificate. That is what it means to
 * every Postgres client but this driver, and Supabase signs its certificates itself, so the driver
 * would refuse to connect.
 */
export const connection = (variable: string) =>
  Config.map(Config.Redacted(variable), (url) => {
    // Not `new URL`, whose error repeats its input, and this one holds a password.
    const isRequire = /[?&]sslmode=require(&|$)/.test(Redacted.value(url));
    return { url, ...(isRequire ? { ssl: { rejectUnauthorized: false } } : {}) };
  });

/**
 * The app's connections, through Supavisor in transaction mode. It can hand each statement to a
 * different backend, so prepared statements are off, here and in development (ADR 0006).
 */
export const Database = PgClient.layerConfig(
  Config.map(connection("DATABASE_URL"), (config) => ({ ...config, prepare: false })),
);

/**
 * Runs one request's work in one transaction. A failure rolls it back, so a refused request
 * changes nothing. No handler can act on a database error, so that is a defect: it is logged and
 * answered with `INTERNAL_ERROR`.
 */
export const transact = <A, E, R>(work: Effect.Effect<A, E | SqlError.SqlError, R>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* Effect.catchIf(sql.withTransaction(work), SqlError.isSqlError, Effect.die);
  });
