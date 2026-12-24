import { expect } from "@effect/vitest";
import { wordlexDay } from "@wordlex/domain/day";
import { type Track, TRACKS } from "@wordlex/domain/track";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { Today } from "#api/Api";
import {
  ANSWER,
  type Answer,
  boardOf,
  browser,
  dataOf,
  describeApi,
  failureOf,
} from "#server/testing/TestServer";

const EN5 = { language: "en", length: 5 } as const;

const rowsOf = (table: "game" | "daily") =>
  Effect.flatMap(SqlClient.SqlClient, (sql) => sql`select * from ${sql(table)}`);

describeApi("GET /api/daily/:language/:length", (test) => {
  test("gives a visitor an empty board and starts nothing", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).get("/api/daily/en/5");

      expect(response.status).toBe(200);
      expect(boardOf(response)).toMatchObject({ status: "playing", guesses: [] });
      expect(yield* rowsOf("game")).toHaveLength(0);
      // It does issue the Daily before reading it, which ADR 0019 asks of every read path.
      expect(yield* rowsOf("daily")).toHaveLength(1);
    }));

  test("shows the Guesses of the Game the token names", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      yield* player.post("/api/game", EN5);
      yield* player.post("/api/guess", { ...EN5, word: "creak" });

      const response = yield* player.get("/api/daily/en/5");
      expect(boardOf(response).guesses).toEqual([
        { word: "creak", marks: ["absent", "absent", "exact", "exact", "absent"] },
      ]);
    }));

  test("varies on the cookie", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).get("/api/daily/en/5");
      expect(response.headers.get("vary")).toContain("Cookie");
    }));

  test("refuses a Track that does not exist", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).get("/api/daily/en/4");
      expect(response.status).toBe(400);
      expect(failureOf(response).code).toBe("VALIDATION_ERROR");
      expect((yield* (yield* browser).get("/api/daily/fr/5")).status).toBe(400);
    }));

  test("says so when a Track has no Answer Pool", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).get("/api/daily/id/6");
      expect(response.status).toBe(503);
      expect(failureOf(response).code).toBe("TRACK_UNAVAILABLE");
    }));
});

/** One Track in the answer for them all. */
const tile = (response: Answer, { language, length }: Track) =>
  dataOf(Today, response).tracks.find(
    (track) => track.language === language && track.length === length,
  );

describeApi("GET /api/daily", (test) => {
  test("answers for every Track, saying which have no Answer Pool", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).get("/api/daily");

      expect(response.status).toBe(200);
      const { day, tracks } = dataOf(Today, response);
      expect(day).toBe(wordlexDay());
      expect(tracks).toHaveLength(TRACKS.length);

      // The fixture gives four Tracks an Answer Pool. The others have none.
      expect(tracks.filter(({ available }) => available)).toHaveLength(4);
      expect(tile(response, { language: "id", length: 6 })?.available).toBe(false);
      expect(tile(response, EN5)).toEqual({
        language: "en",
        length: 5,
        available: true,
        status: "playing",
        guesses: 0,
      });
    }));

  test("creates no Game, but does issue every Daily (ADR 0019)", () =>
    Effect.gen(function* () {
      yield* (yield* browser).get("/api/daily");
      expect(yield* rowsOf("game")).toHaveLength(0);
      expect(yield* rowsOf("daily")).toHaveLength(4);
    }));

  test("counts the Guesses of an anonymous Player's own Games", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      yield* player.post("/api/game", EN5);
      yield* player.post("/api/guess", { ...EN5, word: "creak" });

      const response = yield* player.get("/api/daily");
      expect(tile(response, EN5)).toMatchObject({ status: "playing", guesses: 1 });
      expect(tile(response, { language: "su", length: 5 })).toMatchObject({ guesses: 0 });
    }));

  test("finds a signed-in Player's Games on a device holding no token", () =>
    Effect.gen(function* () {
      const laptop = yield* browser;
      const email = yield* laptop.signIn();
      yield* laptop.post("/api/game", EN5);
      yield* laptop.post("/api/guess", { ...EN5, word: ANSWER.en5 });

      const phone = yield* browser;
      yield* phone.signIn(email);
      expect(tile(yield* phone.get("/api/daily"), EN5)).toMatchObject({
        status: "won",
        guesses: 1,
      });
    }));

  test("shows a signed-out browser nothing, even holding the token", () =>
    Effect.gen(function* () {
      const owner = yield* browser;
      yield* owner.signIn();
      yield* owner.post("/api/game", EN5);
      yield* owner.post("/api/guess", { ...EN5, word: "creak" });

      const after = yield* browser;
      after.cookies["wordlex_game_en_5"] = owner.cookies["wordlex_game_en_5"]!;
      expect(tile(yield* after.get("/api/daily"), EN5)).toMatchObject({
        status: "playing",
        guesses: 0,
      });
    }));
});

describeApi("a signed-in Player on a second device", (test) => {
  test("reads the board and can add to it without a token", () =>
    Effect.gen(function* () {
      const laptop = yield* browser;
      const email = yield* laptop.signIn();
      yield* laptop.post("/api/game", EN5);
      yield* laptop.post("/api/guess", { ...EN5, word: "creak" });

      const phone = yield* browser;
      yield* phone.signIn(email);

      // The board is theirs on sight.
      const seen = yield* phone.get("/api/daily/en/5");
      expect(boardOf(seen).guesses.map(({ word }) => word)).toEqual(["creak"]);

      // And a Guess lands on the same Game rather than being refused.
      const added = yield* phone.post("/api/guess", { ...EN5, word: "sells" });
      expect(added.status).toBe(200);
      expect(boardOf(added).guesses).toHaveLength(2);
      expect(yield* rowsOf("game")).toHaveLength(1);
    }));
});
