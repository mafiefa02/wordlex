// Loads `data/words.csv` into the `word` table (ADR 0018). Run it by hand after the CSV changes.
//
// It never overwrites a row that a person has reviewed, or a new derivation would bring back every
// word a speaker rejected. It deletes nothing either: `daily.word` has no foreign key, so a word
// that left the CSV may still be an Answer. That word can still be typed, but is not picked again.
import * as NodeURL from "node:url";
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { PgClient } from "@effect/sql-pg";
import { Array, Console, Effect, FileSystem, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { connection } from "../src/server/Database.ts";

const CSV = NodeURL.fileURLToPath(new URL("../../../data/words.csv", import.meta.url));
const HEADER = "language,length,word,display,in_answer_pool";

class BadCsv extends Schema.TaggedError<BadCsv>()("BadCsv", { message: Schema.String }) {}

const readWords = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const [header, ...lines] = (yield* fs.readFileString(CSV)).trim().split("\n");
  if (header !== HEADER) {
    return yield* new BadCsv({ message: `the header is "${header}", not "${HEADER}"` });
  }
  return yield* Effect.forEach(lines, (line, index) => {
    const [language, length, word, display, inAnswerPool, ...rest] = line.split(",");
    return inAnswerPool === undefined || rest.length > 0
      ? new BadCsv({ message: `line ${index + 2} does not have 5 fields: ${line}` })
      : Effect.succeed({
          language,
          length: Number(length),
          word,
          display,
          in_answer_pool: inAnswerPool === "true",
        });
  });
});

const seed = Effect.gen(function* () {
  const words = yield* readWords;
  const sql = yield* SqlClient.SqlClient;
  const countWords = sql<{ n: number }>`select count(*)::int as n from word`.pipe(
    Effect.map(([row]) => row?.n ?? 0),
  );

  const before = yield* countWords;
  const { written, retired } = yield* sql.withTransaction(
    Effect.gen(function* () {
      // Tells the `word_reviewed` trigger that this is the seed and not a person.
      yield* sql`set local wordlex.seeding = 'on'`;
      yield* sql`
        create temp table word_seed (
          language text not null,
          length smallint not null,
          word text not null,
          display text not null,
          in_answer_pool boolean not null
        ) on commit drop
      `;
      yield* Effect.forEach(
        Array.chunksOf(words, 2_000),
        (chunk) => sql`insert into word_seed ${sql.insert(chunk)}`,
        { discard: true },
      );
      return {
        // The trigger already keeps a rejected word out of here. `status` is checked as well,
        // because one such row would break a CHECK and take the whole seed down with it.
        written: yield* sql`
          insert into word (language, length, word, display, in_answer_pool)
          select language, length, word, display, in_answer_pool from word_seed
          on conflict (language, length, word) do update
            set display = excluded.display, in_answer_pool = excluded.in_answer_pool
            where word.source = 'derived' and word.reviewed_at is null and word.status = 'active'
          returning 1
        `,
        retired: yield* sql`
          update word set in_answer_pool = false
          where source = 'derived' and reviewed_at is null and in_answer_pool
            and not exists (
              select 1 from word_seed s
              where s.language = word.language and s.length = word.length and s.word = word.word
            )
          returning 1
        `,
      };
    }),
  );
  const after = yield* countWords;
  const added = after - before;

  yield* Console.log(
    [
      `${words.length} rows in the CSV`,
      `  ${added} added, ${written.length - added} updated`,
      `  ${words.length - written.length} left alone because a reviewer had touched them`,
      `  ${retired.length} no longer in the CSV, so no longer answerable`,
      `  ${after} rows in word`,
    ].join("\n"),
  );
});

// The direct connection, not the pooler: this is one long transaction with a temporary table.
const Direct = PgClient.layerConfig(connection("DIRECT_URL"));

NodeRuntime.runMain(Effect.provide(seed, [Direct, NodeServices.layer]));
