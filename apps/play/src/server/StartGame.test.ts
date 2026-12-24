import { expect } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import {
  boardOf,
  browser,
  describeApi,
  failureOf,
  ORIGIN,
  uuid,
  withKey,
} from "#server/testing/TestServer";

const EN5 = { language: "en", length: 5 } as const;

const games = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<{ player_id: string | null }>`select * from game`;
});

describeApi("POST /api/game", (test) => {
  test("starts an anonymous Game and hands back its token", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      const response = yield* player.post("/api/game", EN5);

      expect(response.status).toBe(200);
      expect(boardOf(response)).toMatchObject({ status: "playing", guesses: [] });
      // The Answer is never in a board while the Game is still playing.
      expect(JSON.stringify(response.body)).not.toContain("answer");
      expect(player.cookies["wordlex_game_en_5"]).toBeDefined();

      const rows = yield* games;
      expect(rows).toHaveLength(1);
      expect(rows[0]?.player_id).toBeNull();
    }));

  test("resumes the Game the token names rather than starting a second", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      yield* player.post("/api/game", EN5);
      yield* player.post("/api/guess", { ...EN5, word: "creak" });
      const again = yield* player.post("/api/game", EN5);

      expect(yield* games).toHaveLength(1);
      expect(boardOf(again).guesses).toHaveLength(1);
    }));

  test("gives a second browser its own Game", () =>
    Effect.gen(function* () {
      yield* (yield* browser).post("/api/game", EN5);
      yield* (yield* browser).post("/api/game", EN5);
      expect(yield* games).toHaveLength(2);
    }));

  test("refuses a start with no Idempotency-Key", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).post("/api/game", EN5, { origin: ORIGIN });

      expect(response.status).toBe(400);
      expect(failureOf(response).code).toBe("IDEMPOTENCY_KEY_REQUIRED");
      expect(yield* games).toHaveLength(0);
    }));

  // Neither request has the cookie the other is about to set, so the key is all that joins them,
  // and the unique constraint picks the winner.
  test("makes one Game of two starts racing under the same key", () =>
    Effect.gen(function* () {
      const key = uuid();
      const [first, second] = yield* Effect.all(
        [
          (yield* browser).post("/api/game", EN5, withKey(key)),
          (yield* browser).post("/api/game", EN5, withKey(key)),
        ],
        { concurrency: "unbounded" },
      );

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      expect(yield* games).toHaveLength(1);
    }));

  // A browser that never got the first response has no token, so the key is all that is left to
  // recognise the retry by. Whoever holds it gets the Game, hence the two cases below this one.
  test("hands the Game back to whoever presents the key, having only that to go on", () =>
    Effect.gen(function* () {
      const key = uuid();
      yield* (yield* browser).post("/api/game", EN5, withKey(key));
      // A second browser stands in for the same one having dropped the response.
      const retry = yield* (yield* browser).post("/api/game", EN5, withKey(key));

      expect(retry.status).toBe(200);
      expect(boardOf(retry)).toMatchObject({ status: "playing", guesses: [] });
      expect(yield* games).toHaveLength(1);
    }));

  test("refuses a key that is not a uuid, since a readable one is guessable", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).post("/api/game", EN5, withKey("start:en:5"));

      expect(response.status).toBe(400);
      expect(failureOf(response).code).toBe("IDEMPOTENCY_KEY_REQUIRED");
      expect(yield* games).toHaveLength(0);
    }));

  // A real retry has played nothing, because it never had the token that a Guess needs. So a key
  // whose Game has Guesses has leaked, and handing back the Game would give it away.
  test("refuses a key naming a Game that someone is already playing", () =>
    Effect.gen(function* () {
      const key = uuid();
      const playing = yield* browser;
      yield* playing.post("/api/game", EN5, withKey(key));
      yield* playing.post("/api/guess", { ...EN5, word: "creak" });

      const other = yield* browser;
      const response = yield* other.post("/api/game", EN5, withKey(key));

      expect(response.status).toBe(422);
      expect(failureOf(response).code).toBe("IDEMPOTENCY_KEY_REUSED");
      expect(other.cookies["wordlex_game_en_5"]).toBeUndefined();
      expect(yield* games).toHaveLength(1);
    }));

  test("gives a different key its own Game, since that is a different press", () =>
    Effect.gen(function* () {
      yield* (yield* browser).post("/api/game", EN5, withKey(uuid()));
      yield* (yield* browser).post("/api/game", EN5, withKey(uuid()));
      expect(yield* games).toHaveLength(2);
    }));

  test("refuses a Track that does not exist", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).post("/api/game", { language: "en", length: 4 });
      expect(response.status).toBe(400);
      expect(failureOf(response).code).toBe("VALIDATION_ERROR");
    }));

  test("says so when a Track has no Answer Pool", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).post("/api/game", { language: "id", length: 6 });
      expect(response.status).toBe(503);
      expect(failureOf(response).code).toBe("TRACK_UNAVAILABLE");
      expect(yield* games).toHaveLength(0);
    }));
});

describeApi("POST /api/game, signed in", (test) => {
  test("resumes the Player's Game on a device that holds no token", () =>
    Effect.gen(function* () {
      const laptop = yield* browser;
      const email = yield* laptop.signIn();
      yield* laptop.post("/api/game", EN5);
      yield* laptop.post("/api/guess", { ...EN5, word: "creak" });

      // The same Account, and none of the Game tokens.
      const phone = yield* browser;
      yield* phone.signIn(email);
      const resumed = yield* phone.post("/api/game", EN5);

      expect(resumed.status).toBe(200);
      expect(boardOf(resumed).guesses.map(({ word }) => word)).toEqual(["creak"]);
      expect(yield* games).toHaveLength(1);
    }));

  test("gives one Player one Game per Daily, however many keys they press with", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.signIn();
      yield* me.post("/api/game", EN5, withKey(uuid()));
      yield* me.post("/api/game", EN5, withKey(uuid()));
      expect(yield* games).toHaveLength(1);
    }));
});
