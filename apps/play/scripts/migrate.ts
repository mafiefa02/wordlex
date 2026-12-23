// Brings the database at `DIRECT_URL` up to date with `migrations/`.
//
//   pnpm db:migrate --dry-run    prints what it would do, and changes nothing
//   pnpm db:migrate
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { PgClient } from "@effect/sql-pg";
import { Config, Console, Effect, Layer, Redacted } from "effect";
import { Digest } from "effect/crypto";
import { connection } from "../src/server/Database.ts";
import { migrate, plan } from "../src/server/Migrations.ts";

const args = process.argv.slice(2).filter((arg) => arg !== "--");
const isDryRun = args.includes("--dry-run");
// Someone who mistypes `--dry-run` asked for a preview, and must not get a real run.
const unknown = args.filter((arg) => arg !== "--dry-run");

const list = (title: string, migrations: ReadonlyArray<{ file: string }>) =>
  [
    `${title}: ${migrations.length === 0 ? "none" : migrations.length}`,
    ...migrations.map(({ file }) => `  ${file}`),
  ].join("\n");

const program = Effect.gen(function* () {
  if (unknown.length > 0) {
    return yield* Effect.die(`Unknown argument ${unknown.join(" ")}. The only one is --dry-run.`);
  }
  const { host, pathname } = new URL(Redacted.value(yield* Config.Redacted("DIRECT_URL")));
  const { adopt, apply } = yield* plan;
  yield* Console.log(
    [
      `Database: ${host}${pathname}`,
      list("Record as applied, because Drizzle already ran them", adopt),
      list("Run", apply),
    ].join("\n"),
  );
  if (!isDryRun) yield* migrate;
  return yield* Console.log(isDryRun ? "Dry run. Nothing was changed." : "Done.");
});

// The direct connection, not the pooler, which hands out a different backend per statement.
const Direct = PgClient.layerConfig(connection("DIRECT_URL"));

NodeRuntime.runMain(
  Effect.provide(program, Layer.mergeAll(Direct, NodeServices.layer, Digest.layerWebCrypto)),
);
