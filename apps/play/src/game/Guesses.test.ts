import { wordlexDay } from "@wordlex/domain/day";
import { expect, layer } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Layer, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";
import type { Board } from "#api/Api";
import { ApiClient } from "#api/ApiClient";
import { answered, failed, ScriptedApi } from "#testing/ScriptedApi";
import { GameMessage, SendGuess } from "./Game.ts";
import { GetBoard } from "./GetBoard.ts";
import { Guesses } from "./Guesses.ts";

const EN5 = { language: "en", length: 5 } as const;
const today = wordlexDay();
const board = (...words: ReadonlyArray<string>): Board => ({
  day: today,
  status: "playing",
  guesses: words.map((word) => ({ word, marks: Array.from(word, () => "absent" as const) })),
});
const scored = (...words: ReadonlyArray<string>) =>
  answered({ outcome: "scored", game: board(...words) });
const started = answered({ game: board() });
const noGame = failed(401, "NO_GAME_TOKEN");

const send = (word: string, day = today) =>
  Effect.flatMap(Guesses, (guesses) => guesses.send({ ...EN5, word, day }));

const Live = Layer.mergeAll(SendGuess.layer, GetBoard.layer, Query.layer()).pipe(
  Layer.provideMerge(Guesses.layer),
  Layer.provide(ApiClient.layer),
  Layer.provideMerge(ScriptedApi.layer),
);

layer(Live, { buildPerTest: true })("sending a Guess", (it) => {
  it.effect("starts the Game that the first Guess lacks, then sends the same Guess again", () =>
    Effect.gen(function* () {
      const api = yield* ScriptedApi;
      api.willAnswer(noGame, started, scored("CREAK"));
      const submitted = yield* send("CREAK");

      expect(submitted.game.guesses).toHaveLength(1);
      expect(api.asked.map(({ path }) => path)).toEqual(["/api/guess", "/api/game", "/api/guess"]);
      const [first, start, again] = api.asked;
      expect(first?.key).toMatch(/^[0-9a-f]{8}-/);
      // A second key here would spend a second row.
      expect(again?.key).toBe(first?.key);
      // The start key is a credential of its own.
      expect(start?.key).not.toBe(first?.key);
    }),
  );

  it.effect("sends a Guess whose answer was lost again under its own key", () =>
    Effect.gen(function* () {
      const api = yield* ScriptedApi;
      api.willAnswer("lost", "lost", scored("CREAK"), scored("CREAK", "CREAK"));
      expect(yield* Effect.flip(send("CREAK"))).toMatchObject({ reason: "Unreachable" });
      yield* Effect.flip(send("CREAK"));
      yield* send("CREAK");
      expect(new Set(api.asked.map(({ key }) => key)).size).toBe(1);

      // Answered, so the same word is now a new Guess.
      yield* send("CREAK");
      expect(api.asked[3]?.key).not.toBe(api.asked[0]?.key);
    }),
  );

  it.effect("gives another word another key", () =>
    Effect.gen(function* () {
      const api = yield* ScriptedApi;
      api.willAnswer("lost", scored("HUMID"));
      yield* Effect.flip(send("CREAK"));
      yield* send("HUMID");
      expect(api.asked[1]?.key).not.toBe(api.asked[0]?.key);
    }),
  );

  it.effect("starts one Game when the answer to the start was lost", () =>
    Effect.gen(function* () {
      const api = yield* ScriptedApi;
      api.willAnswer(noGame, "lost", noGame, started, scored("CREAK"));
      yield* Effect.flip(send("CREAK"));
      yield* send("CREAK");
      const starts = api.asked.filter(({ path }) => path === "/api/game");
      expect(starts).toHaveLength(2);
      expect(starts[0]?.key).toBe(starts[1]?.key);
    }),
  );

  it.effect("starts no Game from a board of an earlier WordleX Day", () =>
    Effect.gen(function* () {
      const api = yield* ScriptedApi;
      api.willAnswer(noGame);
      expect(yield* Effect.flip(send("CREAK", "2026-01-01"))).toMatchObject({
        reason: "BoardExpired",
      });
      expect(api.asked).toHaveLength(1);
    }),
  );

  it.effect("tells an answer from no answer", () =>
    Effect.gen(function* () {
      const api = yield* ScriptedApi;
      api.willAnswer(
        failed(500, "INTERNAL_ERROR"),
        { status: 502, body: "a gateway's own page" },
        failed(503, "TRACK_UNAVAILABLE"),
      );
      expect(yield* Effect.flip(send("CREAK"))).toMatchObject({ reason: "Unexpected" });
      expect(yield* Effect.flip(send("CREAK"))).toMatchObject({ reason: "Unreachable" });
      expect(yield* Effect.flip(send("CREAK"))).toMatchObject({ reason: "TrackUnavailable" });
      // None of them said the Guess was scored, so it is still the same Guess.
      expect(new Set(api.asked.map(({ key }) => key)).size).toBe(1);
    }),
  );

  it.effect("turns an ending into the finished board", () =>
    Effect.gen(function* () {
      const game: Board = { ...board("CREAK"), status: "lost", answer: "steal" };
      (yield* ScriptedApi).willAnswer({
        status: 409,
        body: { error: { code: "GAME_OVER", message: "for a log", details: { game } } },
      });
      const message = yield* SendGuess.make({ track: EN5, word: "HUMID", day: today }).effect;
      expect(message).toEqual(GameMessage.FoundGameOver({ game }));
    }),
  );

  it.effect("runs to its end when its screen is gone, and has the board read again", () =>
    Effect.gen(function* () {
      const api = yield* ScriptedApi;
      const arrived = yield* Deferred.make<void>();
      const land = yield* Deferred.make<void>();
      api.willAnswer(
        answered({ game: board() }),
        Deferred.succeed(arrived, undefined).pipe(
          Effect.andThen(Deferred.await(land)),
          Effect.as(scored("CREAK")),
        ),
        answered({ game: board("CREAK") }),
      );
      const shown = yield* Effect.forkChild(
        GetBoard.changes(EN5).pipe(
          Stream.filter(
            (result) => AsyncResult.isSuccess(result) && result.value.guesses.length > 0,
          ),
          Stream.runHead,
        ),
      );
      const run = yield* Effect.forkChild(
        SendGuess.make({ track: EN5, word: "CREAK", day: today }).effect,
      );
      yield* Deferred.await(arrived);
      yield* Fiber.interrupt(run);
      expect(Exit.hasInterrupts(yield* Fiber.await(run))).toBe(true);

      yield* Deferred.succeed(land, undefined);
      yield* Fiber.join(shown);
      expect(api.asked.map(({ path }) => path)).toEqual([
        "/api/daily/en/5",
        "/api/guess",
        "/api/daily/en/5",
      ]);
    }),
  );
});
