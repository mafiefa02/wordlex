import { wordlexDay } from "@wordlex/domain/day";
import { assert, describe, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import type { Board } from "#api/Api";
import { SIDEBAR_QUERY } from "#breakpoints";
import {
  Game,
  GameEvents,
  GameMessage,
  KeepBoard,
  ReadBoardAgain,
  SendGuess,
  WaitBeforeSheet,
  WaitForReveal,
  WaitForShake,
  WaitWithNote,
} from "./Game.ts";
import { ResultSheet, ResultSheetEvents } from "./ResultSheet.ts";
import { Trouble } from "./Trouble.ts";

const track = { language: "en", length: 5 } as const;
const day = wordlexDay();
const empty: Board = { day, status: "playing", guesses: [] };
const creak = {
  word: "creak",
  marks: ["absent", "absent", "present", "exact", "absent"],
} satisfies Board["guesses"][number];

const alert = HtmlLocator.role("alert");
const button = (name: string) => HtmlLocator.role("button", { name });

const open = Effect.fnUntraced(function* (board: Board, popupOpen = false) {
  const scene = yield* HtmlScene.make(Game, { track, next: null, popupOpen });
  return scene.loaded("board", board);
});
type OpenGame = Effect.Success<ReturnType<typeof open>>;

const press = (scene: OpenGame, ...keys: ReadonlyArray<string>) => {
  for (const key of keys) scene.fireDocument("keydown", { key });
  return scene;
};
/** The letters typed into the row that has not been sent. */
const typed = (scene: OpenGame) =>
  scene.all(Locator.attr("data-filled")).map(Locator.textOf).join("");

const ringed = (scene: OpenGame, name: string) =>
  scene
    .expect(Locator.attr("data-next"))
    .toHaveCount(1)
    .expect(Locator.inside(Locator.attr("data-next"), button(name)))
    .toExist();

describe("Game", () => {
  it.effect("holds the keyboard back until there is a board", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Game, { track, next: null, popupOpen: false });
      scene
        .expect(Locator.attr("data-blank"))
        .toHaveCount(30)
        .expect(Locator.attr("inert"))
        .toExist()
        .loaded("board", empty)
        .expect(Locator.attr("data-blank"))
        .toHaveCount(0)
        .expect(Locator.attr("inert"))
        .toBeAbsent()
        .expect(Locator.text("Type to start."))
        .toExist();
    }),
  );

  it.effect("types, deletes and sends from the keys on the screen", () =>
    Effect.gen(function* () {
      const scene = yield* open(empty);
      for (const letter of "CREAM") scene.click(button(letter));
      scene.click(button("Delete")).click(button("K"));
      assert.strictEqual(typed(scene), "CREAK");
      scene
        .click(button("Enter"))
        .expectExact(SendGuess.make({ track, word: "CREAK", day }))
        .resolve(SendGuess, GameMessage.LostGuess())
        .expect(alert)
        .toHaveText("Could not send that guess. Press Enter to try again.");
    }),
  );

  it.effect("types, deletes and sends from a physical keyboard", () =>
    Effect.gen(function* () {
      const scene = press(yield* open(empty), ..."cream", "Backspace", "K");
      assert.strictEqual(typed(scene), "CREAK");
      press(scene, "Enter")
        .expectExact(SendGuess.make({ track, word: "CREAK", day }))
        .resolve(SendGuess, GameMessage.LostGuess());
    }),
  );

  it.effect("leaves shortcuts alone, and every key while a popup is open", () =>
    Effect.gen(function* () {
      const scene = yield* open(empty);
      scene
        .fireDocument("keydown", { key: "1" })
        .expectIgnored()
        .fireDocument("keydown", { key: "r", meta: true })
        .expectIgnored()
        .fireDocument("keydown", { key: "a", ctrl: true })
        .expectIgnored()
        .fireDocument("keydown", { key: "ArrowLeft", alt: true })
        .expectIgnored();

      const behind = yield* open(empty, true);
      for (const key of ["a", " ", "ArrowLeft", "Backspace", "Enter", "Escape"]) {
        behind.fireDocument("keydown", { key }).expectIgnored();
      }
    }),
  );

  it.effect("leaves Enter and Space to the button or link that has focus", () =>
    Effect.gen(function* () {
      const scene = press(yield* open(empty), ..."creak");
      vi.stubGlobal("document", { activeElement: { closest: () => ({}) } });
      scene
        .fireDocument("keydown", { key: "Enter" })
        .expectIgnored()
        .fireDocument("keydown", { key: " " })
        .expectIgnored();
      vi.unstubAllGlobals();
      press(scene, "Enter").resolve(SendGuess, GameMessage.LostGuess());
    }),
  );

  it.effect(
    "leaves a gap with the Space key, fills it by pressing its Tile, and sends the word",
    () =>
      Effect.gen(function* () {
        const scene = yield* open(empty);
        for (const key of ["C", "Space", "E", "A", "K"]) scene.click(button(key));
        scene.click(button("Tile 4, A")).click(button("Tile 2, empty"));
        ringed(scene, "Tile 2, empty").click(button("R"));
        scene.expect(Locator.attr("data-next")).toBeAbsent();
        scene
          .click(button("Enter"))
          .expectExact(SendGuess.make({ track, word: "CREAK", day }))
          .resolve(SendGuess, GameMessage.LostGuess());
      }),
  );

  it.effect("refuses a row with a gap, sends nothing, and rings the first gap", () =>
    Effect.gen(function* () {
      const scene = press(yield* open(empty), "s", " ", "e", "n", "Enter")
        .expectExact(WaitWithNote, WaitForShake)
        .resolve(WaitForShake, GameMessage.CompletedShake())
        .expect(HtmlLocator.role("status"))
        .toHaveText("Not enough letters.");
      ringed(scene, "Tile 2, empty").resolve(WaitWithNote, GameMessage.CompletedWaitWithNote());
    }),
  );

  it.effect("moves the ring with the arrows and Space, and keeps the page from scrolling", () =>
    Effect.gen(function* () {
      const scene = press(yield* open(empty), "s");
      for (const [key, name] of [
        [" ", "Tile 3, empty"],
        ["ArrowLeft", "Tile 2, empty"],
        ["ArrowLeft", "Tile 1, S"],
        ["ArrowRight", "Tile 2, empty"],
      ] as const) {
        ringed(scene.fireDocument("keydown", { key }).expectDefaultPrevented(), name);
      }

      const over = yield* open({ ...empty, status: "won", guesses: [creak] });
      over.fireDocument("keydown", { key: " " }).expectIgnored();
    }),
  );

  it.effect("does not give focus to a pressed Tile or key", () =>
    Effect.gen(function* () {
      const scene = yield* open(empty);
      for (const name of ["Tile 2, empty", "Space"]) {
        scene
          .fire(button(name), "mousedown", { button: 0 })
          .expectDefaultPrevented()
          .expectIgnored();
      }
    }),
  );

  it.effect("says what Space does on the empty row after the first Guess", () =>
    Effect.gen(function* () {
      const hint = Locator.text("Space skips a Tile.");
      const game: Board = { ...empty, guesses: [creak] };
      const scene = press(yield* open(empty), ..."creak", "Enter")
        .resolve(SendGuess, GameMessage.ScoredGuess({ game }))
        .emitted(GameEvents.ToggledTurning({ turning: true }))
        .resolve(KeepBoard, null)
        .loaded("board", game)
        .expect(hint)
        .toBeAbsent()
        .resolve(WaitForReveal, GameMessage.CompletedReveal())
        .emitted(GameEvents.ToggledTurning({ turning: false }))
        .expect(hint)
        .toExist();
      press(scene, " ").expect(hint).toBeAbsent();

      (yield* open({ ...empty, guesses: [creak, creak] })).expect(hint).toBeAbsent();
      (yield* open({ ...empty, status: "won", guesses: [creak] })).expect(hint).toBeAbsent();
    }),
  );

  it.effect("colours a key only once the row that earned its Mark has turned", () =>
    Effect.gen(function* () {
      const game: Board = { ...empty, guesses: [creak] };
      const scene = press(yield* open(empty), ..."creak", "Enter")
        .resolve(SendGuess, GameMessage.ScoredGuess({ game }))
        .emitted(GameEvents.ToggledTurning({ turning: true }))
        .resolve(KeepBoard, null)
        .loaded("board", game);
      scene
        .expect(HtmlLocator.label("E, present"))
        .toHaveText("E")
        .expect(button("E"))
        .toHaveAttribute("data-mark", false)
        .resolve(WaitForReveal, GameMessage.CompletedReveal())
        .emitted(GameEvents.ToggledTurning({ turning: false }))
        .expect(button("E"))
        .toHaveAttribute("data-mark", "present")
        .expect(button("A"))
        .toHaveAttribute("data-mark", "exact");
    }),
  );

  it.effect("says that a word is unknown, and keeps the row", () =>
    Effect.gen(function* () {
      const scene = press(yield* open(empty), ..."zzzzz", "Enter")
        .resolve(SendGuess, GameMessage.RefusedUnknownWord({ game: empty }))
        .resolve(KeepBoard, null)
        .expect(HtmlLocator.role("status"))
        .toHaveText("Not in our dictionary yet. We noted it.");
      assert.strictEqual(typed(scene), "ZZZZZ");
      scene
        .resolve(WaitForShake, GameMessage.CompletedShake())
        .resolve(WaitWithNote, GameMessage.CompletedWaitWithNote())
        .expect(HtmlLocator.role("status"))
        .toHaveText("");
    }),
  );

  it.effect("says when the board could not be read, and reads it again on request", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Game, { track, next: null, popupOpen: false });
      scene
        .loadFailed("board", new Trouble({ reason: "Unreachable" }))
        .expect(alert)
        .toHaveText("Could not reach the game.")
        .click(button("Try again"))
        .expectExact(ReadBoardAgain.make({ track }))
        .resolve(ReadBoardAgain, Component.noop)
        .loaded("board", empty)
        .expect(alert)
        .toBeAbsent();
    }),
  );

  it.effect("offers another Track, and no retry, when this one has no words", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Game, { track, next: null, popupOpen: false });
      scene
        .loadFailed("board", new Trouble({ reason: "TrackUnavailable" }))
        .expect(alert)
        .toHaveText("No words here yet.")
        .expect(Locator.text("Pick another word."))
        .toExist()
        .expect(button("Try again"))
        .toBeAbsent();
    }),
  );

  it.effect("keeps the board that a failed read stands behind", () =>
    Effect.gen(function* () {
      const scene = yield* open({ ...empty, guesses: [creak] });
      scene
        .loadFailed("board", new Trouble({ reason: "Unreachable" }))
        .expect(HtmlLocator.label("C, absent"))
        .toExist()
        .expect(alert)
        .toBeAbsent();
    }),
  );

  it.effect("opens a finished Game on its board, with the result a press away", () =>
    Effect.gen(function* () {
      const scene = yield* open({ ...empty, status: "won", guesses: [creak] });
      scene
        .expect(Locator.attr("inert"))
        .toBeAbsent()
        .click(button("See result"))
        // The board behind the sheet takes no press and no focus.
        .expect(Locator.attr("inert"))
        .toExist()
        .childEmit(ResultSheet, ResultSheetEvents.RequestedClose())
        .expect(Locator.attr("inert"))
        .toBeAbsent()
        .click(button("See result"));
      press(scene, "Escape").expect(button("See result")).toExist();
    }),
  );

  it.effect("puts the result where the keyboard was on a wide page, once the row has turned", () =>
    Effect.gen(function* () {
      const game: Board = { ...empty, status: "lost", guesses: [creak] };
      const scene = press((yield* open(empty)).mediaQuery(SIDEBAR_QUERY, true), ..."creak", "Enter")
        .resolve(SendGuess, GameMessage.ScoredGuess({ game }))
        .emitted(GameEvents.ToggledTurning({ turning: true }))
        .resolve(KeepBoard, null)
        .loaded("board", game);
      scene
        .expect(button("Q"))
        .toExist()
        .resolve(WaitForReveal, GameMessage.CompletedReveal())
        .emitted(GameEvents.ToggledTurning({ turning: false }))
        .resolve(WaitBeforeSheet, GameMessage.CompletedWaitBeforeSheet())
        .expect(button("Q"))
        .toBeAbsent()
        // The board stays in full view, and there is no sheet to open.
        .expect(Locator.attr("inert"))
        .toBeAbsent()
        .expect(button("See result"))
        .toBeAbsent()
        .mediaQuery(SIDEBAR_QUERY, false)
        .expect(button("See result"))
        .toExist();
    }),
  );
});
