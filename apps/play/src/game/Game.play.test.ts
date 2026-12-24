import { wordlexDay } from "@wordlex/domain/day";
import { expect, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import type { Board } from "#api/Api";
import { ApiClient } from "#api/ApiClient";
import { answered, failed, ScriptedApi } from "#testing/ScriptedApi";
import { Game, GameLayer } from "./Game.ts";

const props = { track: { language: "en", length: 5 }, next: null, popupOpen: false } as const;
const empty: Board = { day: wordlexDay(), status: "playing", guesses: [] };
const won: Board = {
  ...empty,
  status: "won",
  guesses: [{ word: "steal", marks: ["exact", "exact", "exact", "exact", "exact"] }],
  answer: "steal",
};

/** The Game with its real Commands and queries, over a scripted API. */
const WholeGame = Game.pipe(Component.provide(GameLayer.pipe(Layer.provide(ApiClient.layer))));

layer(ScriptedApi.layer.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })(
  "Game",
  (it) => {
    it.effect("is played from the first letter to the result", () =>
      Effect.gen(function* () {
        const api = yield* ScriptedApi;
        api.willAnswer(
          answered({ game: empty }),
          failed(401, "NO_GAME_TOKEN"),
          answered({ game: empty }),
          answered({ outcome: "scored", game: won }),
        );
        const play = yield* HtmlPlay.make(WholeGame, props);
        for (const key of ["s", "t", "e", "a", "l", "Enter"]) yield* play.press(key);
        yield* play.expect(HtmlLocator.label("S, exact")).toExist();

        // The row turns, the Tiles hop, and only then does the sheet come up.
        yield* play.expect(Locator.text("Solved in 1")).toBeAbsent();
        yield* TestClock.adjust("1100 millis");
        yield* play.expect(Locator.text("Solved in 1")).toExist();
        expect(api.asked.map(({ path }) => path)).toEqual([
          "/api/daily/en/5",
          "/api/guess",
          "/api/game",
          "/api/guess",
        ]);
      }),
    );

    it.effect("never reads the board on its own (ADR 0031)", () =>
      Effect.gen(function* () {
        const api = yield* ScriptedApi;
        api.willAnswer(answered({ game: empty }));
        const play = yield* HtmlPlay.make(WholeGame, props);
        yield* play.expect(Locator.text("Type to start.")).toExist();

        yield* TestHost.setVisible(false);
        yield* TestHost.setOnline(false);
        yield* TestClock.adjust("2 hours");
        yield* TestHost.setOnline(true);
        yield* TestHost.setVisible(true);
        yield* TestHost.settle;
        expect(api.asked).toHaveLength(1);
      }),
    );
  },
);
