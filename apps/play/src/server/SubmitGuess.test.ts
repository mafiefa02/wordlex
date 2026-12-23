import { expect } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { Submitted } from "#api/Api";
import {
  ANSWER,
  boardOf,
  browser,
  dataOf,
  describeApi,
  failureOf,
  ORIGIN,
  uuid,
  withKey,
  WRONG_EN5,
} from "#server/testing/TestServer";

const EN5 = { language: "en", length: 5 } as const;
const SU5 = { language: "su", length: 5 } as const;
const JV7 = { language: "jv", length: 7 } as const;

/** A browser part-way through today's English-5 Game. */
const playing = Effect.gen(function* () {
  const player = yield* browser;
  yield* player.post("/api/game", EN5);
  return player;
});

type Browser = Effect.Success<typeof browser>;
const submit = (player: Browser, word: string) => player.post("/api/guess", { ...EN5, word });

const rowsOf = (table: "game" | "guess" | "unknown_word_attempt") =>
  Effect.flatMap(SqlClient.SqlClient, (sql) => sql`select * from ${sql(table)}`);

describeApi("POST /api/guess", (test) => {
  test("refuses without a Game token, and records nothing", () =>
    Effect.gen(function* () {
      const response = yield* submit(yield* browser, "creak");

      expect(response.status).toBe(401);
      expect(failureOf(response).code).toBe("NO_GAME_TOKEN");
      expect(yield* rowsOf("game")).toHaveLength(0);
      expect(yield* rowsOf("guess")).toHaveLength(0);
    }));

  test("refuses a token this browser was not given", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).post(
        "/api/guess",
        { ...EN5, word: "creak" },
        { ...withKey(uuid()), cookie: `wordlex_game_en_5=${uuid()}` },
      );
      expect(response.status).toBe(401);
    }));

  test("refuses a real Game's token with a signature that is not ours", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const [gameId = "", signature = ""] = player.cookies["wordlex_game_en_5"]?.split(".") ?? [];
      const forged = `${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`;
      for (const token of [`${gameId}.${forged}`, `${gameId}.${signature}.more`, gameId]) {
        const response = yield* (yield* browser).post(
          "/api/guess",
          { ...EN5, word: "creak" },
          { ...withKey(uuid()), cookie: `wordlex_game_en_5=${token}` },
        );
        expect(response.status).toBe(401);
      }
      expect(yield* rowsOf("guess")).toHaveLength(0);
    }));

  test("refuses a token issued for another Track", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      // The same signed value, presented under the Sundanese Track's cookie name.
      const response = yield* player.post(
        "/api/guess",
        { ...SU5, word: "maneh" },
        {
          ...withKey(uuid()),
          cookie: `wordlex_game_su_5=${player.cookies["wordlex_game_en_5"]}`,
        },
      );
      expect(response.status).toBe(401);
    }));

  test("stops a word that is the wrong shape before the Dictionary sees it", () =>
    Effect.gen(function* () {
      const player = yield* playing;

      const wrongLength = yield* submit(player, "abcd");
      expect(wrongLength.status).toBe(400);
      expect(failureOf(wrongLength).code).toBe("MALFORMED_WORD");
      expect((yield* submit(player, "12345")).status).toBe(400);
      // Nothing that fails this check is an Unknown Word (ADR 0009).
      expect(yield* rowsOf("unknown_word_attempt")).toHaveLength(0);
    }));

  test("scores a Guess the Dictionary has", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const response = yield* submit(player, "creak");

      expect(dataOf(Submitted, response).outcome).toBe("scored");
      expect(boardOf(response).guesses).toEqual([
        { word: "creak", marks: ["absent", "absent", "exact", "exact", "absent"] },
      ]);
      const rows = yield* rowsOf("guess");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ position: 1 });
    }));

  test("folds accents the way the Dictionary was folded", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      yield* player.post("/api/game", SU5);
      const response = yield* player.post("/api/guess", { ...SU5, word: "MANÉH" });

      expect(dataOf(Submitted, response).outcome).toBe("scored");
      expect(boardOf(response).status).toBe("won");
    }));

  test("reveals the Answer as it is spelled, once the Game is over", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      yield* player.post("/api/game", SU5);
      const response = yield* player.post("/api/guess", { ...SU5, word: "maneh" });

      expect(boardOf(response).answer).toBe("manéh");
    }));

  test("spends no row on an Unknown Word, and logs it once per Game", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const response = yield* submit(player, "zzzzz");

      expect(response.status).toBe(200);
      expect(dataOf(Submitted, response).outcome).toBe("unknown_word");
      expect(boardOf(response).guesses).toHaveLength(0);
      expect(yield* rowsOf("guess")).toHaveLength(0);

      const [logged] = yield* rowsOf("unknown_word_attempt");
      expect(logged).toMatchObject({
        language: "en",
        length: 5,
        word: "zzzzz",
        player_id: null,
        game_id: expect.any(String),
      });
    }));

  test("counts the same Unknown Word from the same Game once", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      yield* submit(player, "zzzzz");
      yield* submit(player, "zzzzz");
      expect(yield* rowsOf("unknown_word_attempt")).toHaveLength(1);
    }));

  test("counts two different Unknown Words separately", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      yield* submit(player, "zzzzz");
      yield* submit(player, "qqqqq");
      expect(yield* rowsOf("unknown_word_attempt")).toHaveLength(2);
    }));

  test("takes the Answer even after a reviewer has rejected it", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const sql = yield* SqlClient.SqlClient;
      // The Daily is frozen for the rest of the day (ADR 0019), so a Game against a word that has
      // just left the Dictionary has to stay winnable.
      yield* sql`
        update word set status = 'rejected', in_answer_pool = false where word = ${ANSWER.en5}
      `;

      const response = yield* submit(player, ANSWER.en5);
      expect(boardOf(response).status).toBe("won");
    }));

  test("ends the Game as won and shows the Answer", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      yield* submit(player, "creak");
      const response = yield* submit(player, ANSWER.en5);

      expect(boardOf(response)).toMatchObject({ status: "won", answer: ANSWER.en5 });
      const [row] = yield* rowsOf("game");
      expect(row).toMatchObject({ status: "won" });
    }));

  test("ends the Game as lost once the budget is spent", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      // One at a time, because each one takes the next row.
      const answers = yield* Effect.forEach(WRONG_EN5, (wrong) => submit(player, wrong));

      const last = boardOf(answers.at(-1)!);
      expect(last).toMatchObject({ status: "lost", answer: ANSWER.en5 });
      expect(last.guesses).toHaveLength(WRONG_EN5.length);
    }));

  test("refuses a Guess against a Game that is over", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      yield* submit(player, ANSWER.en5);
      const response = yield* submit(player, "creak");

      expect(response.status).toBe(409);
      expect(failureOf(response).code).toBe("GAME_OVER");
      // The one failure that carries a board, so the client can render the finished Game without
      // asking again.
      expect(failureOf(response).details).toMatchObject({
        game: { status: "won", answer: ANSWER.en5 },
      });
      expect(yield* rowsOf("guess")).toHaveLength(1);
    }));

  test("plays a seven-Tile Track the same way, with a Guess more to spend", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      yield* player.post("/api/game", JV7);

      const scored = yield* player.post("/api/guess", { ...JV7, word: "kawanan" });
      expect(boardOf(scored).guesses).toEqual([
        {
          word: "kawanan",
          marks: ["present", "exact", "absent", "exact", "exact", "exact", "exact"],
        },
      ]);

      const won = yield* player.post("/api/guess", { ...JV7, word: ANSWER.jv7 });
      expect(boardOf(won)).toMatchObject({ status: "won", answer: ANSWER.jv7 });
    }));

  test("refuses a submission with no Idempotency-Key", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const response = yield* player.post(
        "/api/guess",
        { ...EN5, word: "creak" },
        { origin: ORIGIN },
      );

      expect(response.status).toBe(400);
      expect(failureOf(response).code).toBe("IDEMPOTENCY_KEY_REQUIRED");
      expect(yield* rowsOf("guess")).toHaveLength(0);
    }));

  test("spends one row when a submission is retried under the same key", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const key = uuid();
      const send = player.post("/api/guess", { ...EN5, word: "creak" }, withKey(key));
      const first = yield* send;
      const retry = yield* send;

      expect(retry.status).toBe(200);
      expect(dataOf(Submitted, retry).outcome).toBe("scored");
      expect(boardOf(retry).guesses).toEqual(boardOf(first).guesses);
      expect(yield* rowsOf("guess")).toHaveLength(1);
    }));

  test("spends one row when the same submission arrives several times at once", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const send = player.post("/api/guess", { ...EN5, word: "creak" }, withKey(uuid()));
      const answers = yield* Effect.all(
        Array.from({ length: 5 }, () => send),
        { concurrency: "unbounded" },
      );

      expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
      expect(yield* rowsOf("guess")).toHaveLength(1);
    }));

  test("never spends more than the budget, however many Guesses arrive at once", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const answers = yield* Effect.forEach(
        [...WRONG_EN5, ...WRONG_EN5],
        (wrong) => submit(player, wrong),
        { concurrency: "unbounded" },
      );

      expect(answers.filter(({ status }) => status === 200)).toHaveLength(6);
      expect(answers.filter(({ status }) => status === 409)).toHaveLength(6);
      expect(yield* rowsOf("guess")).toHaveLength(6);
    }));

  // The response a client most needs to recover, and the one an ordering mistake loses: a retry
  // lands on a Game that is no longer `playing`, so a status check ahead of the key would answer
  // it with GAME_OVER.
  test("replays the winning Guess rather than calling the Game over", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const send = player.post("/api/guess", { ...EN5, word: ANSWER.en5 }, withKey(uuid()));
      yield* send;
      const retry = yield* send;

      expect(retry.status).toBe(200);
      expect(dataOf(Submitted, retry).outcome).toBe("scored");
      expect(boardOf(retry)).toMatchObject({ status: "won", answer: ANSWER.en5 });
      expect(yield* rowsOf("guess")).toHaveLength(1);
    }));

  test("refuses a key that comes back naming a different word", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const key = uuid();
      yield* player.post("/api/guess", { ...EN5, word: "creak" }, withKey(key));
      const reused = yield* player.post("/api/guess", { ...EN5, word: "sells" }, withKey(key));

      expect(reused.status).toBe(422);
      expect(failureOf(reused).code).toBe("IDEMPOTENCY_KEY_REUSED");
      expect(yield* rowsOf("guess")).toHaveLength(1);
    }));

  // The reuse check sits ahead of the status check as well as ahead of the scoring, so a client
  // bug reads as a client bug whatever state the Game is in.
  test("refuses a reused key even once the Game is over", () =>
    Effect.gen(function* () {
      const player = yield* playing;
      const key = uuid();
      yield* player.post("/api/guess", { ...EN5, word: "creak" }, withKey(key));
      yield* player.post("/api/guess", { ...EN5, word: ANSWER.en5 });
      const reused = yield* player.post("/api/guess", { ...EN5, word: "sells" }, withKey(key));

      expect(reused.status).toBe(422);
      expect(failureOf(reused).code).toBe("IDEMPOTENCY_KEY_REUSED");
    }));

  test("says so when a Track has no Answer Pool", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).post("/api/guess", {
        language: "id",
        length: 6,
        word: "kucing",
      });
      expect(response.status).toBe(503);
      expect(failureOf(response).code).toBe("TRACK_UNAVAILABLE");
    }));
});
