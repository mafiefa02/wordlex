import { expect } from "@effect/vitest";
import { wordlexDay } from "@wordlex/domain/day";
import { Effect, Layer, Option } from "effect";
import { HttpRouter } from "effect/http";
import { SqlClient } from "effect/sql";
import { ApiLive } from "#server/ApiLive";
import { Logging } from "#server/Logging";
import {
  boardOf,
  browser,
  describeApi,
  failureOf,
  ORIGIN,
  TestConfig,
  uuid,
  withKey,
} from "#server/testing/TestServer";

const EN5 = { language: "en", length: 5 } as const;
const games = Effect.flatMap(SqlClient.SqlClient, (sql) => sql`select 1 from game`);

describeApi("the server", (test) => {
  // Every other case builds the API with a quiet logger, so nothing else here exercises the one
  // that the deployed server uses.
  test("boots with its own logger", () =>
    Effect.gen(function* () {
      const web = HttpRouter.toWebHandler(ApiLive.pipe(Layer.provide([Logging, TestConfig])));
      yield* Effect.promise(() => web.ready());
      yield* Effect.promise(() => web.dispose());
    }));

  test("answers /api/health with the WordleX Day", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).get("/api/health");
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ data: { ok: true, day: wordlexDay() } });
    }));

  test("answers a route nobody wrote in the same shape as one somebody did", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).get("/api/nope");
      expect(response.status).toBe(404);
      expect(failureOf(response).code).toBe("NOT_FOUND");
      // The method counts too, and so does a parameter too long for the router to look at.
      expect(failureOf(yield* (yield* browser).get("/api/game")).code).toBe("NOT_FOUND");
      const long = yield* (yield* browser).get(`/api/daily/${"x".repeat(500)}/5`);
      expect(["NOT_FOUND", "VALIDATION_ERROR"]).toContain(failureOf(long).code);
    }));

  test("puts a request that no handler could read in the envelope too", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      const malformed = yield* player.post("/api/game", "{", {
        origin: ORIGIN,
        "content-type": "application/json",
      });
      expect(malformed.status).toBe(400);
      expect(failureOf(malformed).code).toBe("REQUEST_REJECTED");

      const wrongType = yield* player.post("/api/game", "<game/>", {
        origin: ORIGIN,
        "content-type": "application/xml",
      });
      expect(wrongType.status).toBe(415);
      expect(failureOf(wrongType).code).toBe("REQUEST_REJECTED");
    }));

  test("refuses a body over 1 MiB without reading it all", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      const huge = { ...EN5, padding: "x".repeat(3_000_000) };
      const response = yield* player.post("/api/game", huge);
      expect(response.status).toBe(413);
      expect(failureOf(response).code).toBe("REQUEST_REJECTED");
      expect(yield* games).toHaveLength(0);
      const signIn = yield* player.post("/api/auth/sign-in/social", huge);
      expect(signIn.status).toBe(413);
    }));

  // Some uptime monitors probe with HEAD.
  test("answers HEAD wherever it answers GET", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      expect((yield* player.head("/api/health")).status).toBe(200);
      expect((yield* player.head("/api/nope")).status).toBe(404);
    }));

  // Looking up the session takes a connection. A request that did so while its transaction held
  // another would wait forever once ten of them had taken the whole pool.
  test("keeps answering when more signed-in requests arrive than there are connections", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.signIn();
      const burst = Array.from({ length: 24 }, (_, i) =>
        [
          me.get("/api/daily"),
          me.get("/api/daily/en/5"),
          me.get("/api/me"),
          me.get("/api/me/history"),
          me.post("/api/game", EN5),
          me.post("/api/guess", { ...EN5, word: "creak" }),
        ].at(i % 6)!,
      );
      const answers = yield* Effect.all(burst, { concurrency: "unbounded" }).pipe(
        Effect.timeoutOption("10 seconds"),
      );
      expect(Option.isSome(answers)).toBe(true);
      expect((yield* me.get("/api/health")).status).toBe(200);
    }));

  test("tells every cache to keep nothing", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      const answers = [
        yield* player.get("/api/daily/en/5"),
        yield* player.post("/api/game", EN5),
        yield* player.get("/api/nope"),
        yield* player.post("/api/game", EN5, {}),
      ];
      expect(answers.map(({ headers }) => headers.get("cache-control"))).toEqual(
        answers.map(() => "private, no-store"),
      );
    }));
});

describeApi("the Origin check", (test) => {
  test("refuses a write with no Origin, and starts nothing", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).post("/api/game", EN5, {});
      expect(response.status).toBe(403);
      expect(failureOf(response).code).toBe("ORIGIN_NOT_ALLOWED");
      expect(yield* games).toHaveLength(0);
    }));

  test("refuses a write from an Origin that is not ours", () =>
    Effect.gen(function* () {
      const foreign = { ...withKey(uuid()), origin: "https://evil.example" };
      const player = yield* browser;
      expect((yield* player.post("/api/game", EN5, foreign)).status).toBe(403);
      // The router takes these spellings of the same path, so the check has to as well.
      expect((yield* player.post("//api/game", EN5, foreign)).status).toBe(403);
      expect((yield* player.post("/%61pi/game", EN5, foreign)).status).toBe(403);
      expect((yield* player.post("/api/auth/sign-out", {}, foreign)).status).toBe(403);
      expect(yield* games).toHaveLength(0);
    }));

  test("leaves a Game already in play alone, which is what it is for", () =>
    Effect.gen(function* () {
      const player = yield* browser;
      yield* player.post("/api/game", EN5);
      const token = player.cookies["wordlex_game_en_5"];

      // The attack the check exists to stop: a cross-site POST would start a second Game and
      // overwrite the token, discarding the first (ADR 0022).
      const response = yield* player.post("/api/game", EN5, { origin: "https://evil.example" });

      expect(response.status).toBe(403);
      expect(yield* games).toHaveLength(1);
      expect(player.cookies["wordlex_game_en_5"]).toBe(token);
    }));

  test("lets a read through without one, since a read carries no Answer", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).get("/api/daily/en/5");
      expect(response.status).toBe(200);
      expect(boardOf(response).answer).toBeUndefined();
    }));
});
