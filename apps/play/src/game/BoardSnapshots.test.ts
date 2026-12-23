import { wordlexDay } from "@wordlex/domain/day";
import { expect, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";
import type { Board } from "#api/Api";
import { ApiClient } from "#api/ApiClient";
import { answered, ScriptedApi } from "#testing/ScriptedApi";
import { BoardSnapshots } from "./BoardSnapshots.ts";
import { GetBoard } from "./GetBoard.ts";

const EN5 = { language: "en", length: 5 } as const;
const lost: Board = {
  day: wordlexDay(),
  status: "lost",
  guesses: [{ word: "creak", marks: ["absent", "absent", "present", "present", "absent"] }],
  answer: "steal",
};
const { answer: _answer, ...withoutAnswer } = lost;

/** One visit to the page, over the storage that outlives it. */
const visit = <A, E>(body: Effect.Effect<A, E, GetBoard | Query.Cache | ScriptedApi>) =>
  Effect.gen(function* () {
    const storage = yield* KeyValueStore.KeyValueStore;
    const page = yield* Layer.build(
      Layer.merge(GetBoard.layer, Query.layer()).pipe(
        Layer.provideMerge(BoardSnapshots.layer),
        Layer.provide(ApiClient.layer),
        Layer.provideMerge(ScriptedApi.layer),
        Layer.provide(Layer.succeed(KeyValueStore.KeyValueStore, storage)),
        Layer.fresh,
      ),
    );
    return yield* Effect.provideContext(body, page);
  }).pipe(Effect.scoped);

const read = (...boards: ReadonlyArray<Board>) =>
  Effect.gen(function* () {
    (yield* ScriptedApi).willAnswer(...boards.map((game) => answered({ game })));
    return yield* GetBoard.get(EN5);
  });

const seeded = Effect.map(GetBoard.peek(EN5), AsyncResult.value);

const stored = Effect.gen(function* () {
  const storage = yield* KeyValueStore.KeyValueStore;
  const keys = yield* storage.keys;
  return yield* Effect.forEach(keys, (key) =>
    Effect.map(storage.get(key), (value) => [key, value]),
  );
});

/** Puts the saved board on another WordleX Day, as a night with the page closed does. */
const age = Effect.gen(function* () {
  const storage = yield* KeyValueStore.KeyValueStore;
  yield* Effect.forEach(yield* storage.keys, (key) =>
    storage.modify(key, (value) => value.replace(lost.day, "2026-01-01")),
  );
});

layer(KeyValueStore.layerMemory, { buildPerTest: true })("the saved board", (it) => {
  it.effect("shows the last board before the API has answered", () =>
    Effect.gen(function* () {
      yield* visit(read(lost));
      const first = yield* visit(seeded);
      expect(first).toMatchObject({ _tag: "Some", value: withoutAnswer });
    }),
  );

  it.effect("is only a start: opening the Track still asks the API", () =>
    Effect.gen(function* () {
      yield* visit(read({ ...withoutAnswer, status: "playing" }));
      expect(yield* visit(read(lost))).toEqual(lost);
    }),
  );

  it.effect("never holds the Answer", () =>
    Effect.gen(function* () {
      yield* visit(read(lost));
      const text = JSON.stringify(yield* stored);
      expect(text).toContain("creak");
      expect(text).not.toContain("steal");
      expect(text).not.toContain("answer");
    }),
  );

  it.effect("is dropped once its WordleX Day is over", () =>
    Effect.gen(function* () {
      yield* visit(read(lost));
      yield* age;
      expect(yield* visit(seeded)).toMatchObject({ _tag: "None" });
      expect(yield* stored).toEqual([]);
    }),
  );

  it.effect("goes when the Player signs out, and takes nothing else with it", () =>
    Effect.gen(function* () {
      const storage = yield* KeyValueStore.KeyValueStore;
      yield* storage.set("someone else's", "kept");
      // The app before this one saved boards under keys of its own.
      yield* storage.set("wordlex:board:v1:en:5", "old");
      yield* visit(read(lost));
      yield* visit(
        Effect.gen(function* () {
          // A board that arrives just before the sign-out is still waiting to be written.
          yield* read(lost);
          yield* (yield* BoardSnapshots).clear;
        }),
      );
      expect(yield* stored).toEqual([["someone else's", "kept"]]);
    }),
  );
});
