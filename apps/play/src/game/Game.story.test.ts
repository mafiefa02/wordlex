import { wordlexDay } from "@wordlex/domain/day";
import { assert, describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { Story } from "effect/ui/testing";
import type { Board } from "#api/Api";
import { hasNoLetters, wordOf } from "./Draft.ts";
import {
  Game,
  GameEvents,
  GameMessage,
  KeepBoard,
  ReadBoardAgain,
  Row,
  SendGuess,
  WaitBeforeSheet,
  WaitForHop,
  WaitForReveal,
  WaitForShake,
  WaitWithNote,
} from "./Game.ts";
import { Trouble } from "./Trouble.ts";

const track = { language: "en", length: 5 } as const;
const props = { track, next: null, popupOpen: false };
const day = wordlexDay();
const empty: Board = { day, status: "playing", guesses: [] };
const after = (status: Board["status"], count: number): Board => ({
  day,
  status,
  guesses: Array.from({ length: count }, () => ({
    word: "creak",
    marks: ["absent", "absent", "present", "present", "absent"] as const,
  })),
});

const opened = Effect.fnUntraced(function* (board: Board) {
  const story = yield* Story.make(Game, props);
  return story.loaded("board", board);
});

const enter = GameMessage.PressedEnter({ day });
type OpenGame = Effect.Success<ReturnType<typeof opened>>;
const type = (story: OpenGame, word: string) => {
  for (const letter of word) story.send(GameMessage.PressedLetter({ letter }));
  return story;
};
const word = (story: OpenGame) => wordOf(story.model.draft);
const isEmpty = (story: OpenGame) => hasNoLetters(story.model.draft);
const sentGuess = SendGuess.make({ track, word: "CREAK", day });

describe("Game", () => {
  it.effect("fills the row, stops at its end, and deletes from its end", () =>
    Effect.gen(function* () {
      const story = type(yield* opened(empty), "CREAKS");
      assert.strictEqual(word(story), "CREAK");
      type(story.send(GameMessage.PressedDelete()), "M");
      assert.strictEqual(word(story), "CREAM");
    }),
  );

  it.effect("takes no key while there is no board, a Guess is out, or the Game is over", () =>
    Effect.gen(function* () {
      const failed = (yield* Story.make(Game, props)).loadFailed(
        "board",
        new Trouble({ reason: "Unreachable" }),
      );
      assert.isTrue(isEmpty(type(failed, "A")));

      const over = type(yield* opened(after("won", 1)), "A").send(enter);
      assert.isTrue(isEmpty(over));

      const out = type(yield* opened(empty), "CREAK").send(enter);
      out.keepPending(SendGuess).send(GameMessage.PressedDelete()).send(enter);
      assert.strictEqual(word(out), "CREAK");
      out.expectExact(sentGuess).resolve(SendGuess, GameMessage.LostGuess());
    }),
  );

  it.effect("refuses a short row, and a board whose WordleX Day is over, without sending", () =>
    Effect.gen(function* () {
      const story = type(yield* opened(empty), "CRE").send(enter);
      assert.strictEqual(story.model.note?.text, "Not enough letters.");
      story
        .expectExact(WaitWithNote, WaitForShake)
        .resolve(WaitForShake, GameMessage.CompletedShake())
        .resolve(WaitWithNote, GameMessage.CompletedWaitWithNote());
      expect(story.model.note).toBeNull();

      type(story, "AK").send(GameMessage.PressedEnter({ day: "2999-01-01" }));
      assert.match(story.model.note?.text ?? "", /expired/);
      story
        .expectExact(WaitWithNote, WaitForShake)
        .resolve(WaitForShake, GameMessage.CompletedShake())
        .resolve(WaitWithNote, GameMessage.CompletedWaitWithNote());
    }),
  );

  it.effect("keeps the row of a lost Guess, and sends the same word again on Enter", () =>
    Effect.gen(function* () {
      const story = type(yield* opened(empty), "CREAK")
        .send(enter)
        .expectExact(sentGuess)
        .resolve(SendGuess, GameMessage.LostGuess());
      assert.strictEqual(word(story), "CREAK");
      expect(story.model.row).toEqual(Row.Unanswered());

      // A letter changes nothing in a full row, so the message has to stay.
      story.send(GameMessage.PressedLetter({ letter: "S" }));
      expect(story.model.row).toEqual(Row.Unanswered());

      story
        .send(GameMessage.PressedArrow({ by: -1 }))
        .send(GameMessage.PressedSpace())
        .send(GameMessage.PressedTile({ column: 0 }));
      type(story, "C");
      expect(story.model.row).toEqual(Row.Unanswered());

      story.send(enter).expectExact(sentGuess).resolve(SendGuess, GameMessage.LostGuess());
      story.send(GameMessage.PressedDelete());
      expect(story.model.row).toEqual(Row.Typing());
    }),
  );

  it.effect("turns the row, then hops, then opens the sheet, after a win", () =>
    Effect.gen(function* () {
      const game = after("won", 1);
      const story = type(yield* opened(empty), "CREAK")
        .send(enter)
        .resolve(SendGuess, GameMessage.ScoredGuess({ game }))
        .expectExact(KeepBoard.make({ track, game }), WaitForReveal.make({ millis: 720 }))
        .emitted(GameEvents.ToggledTurning({ turning: true }))
        .resolve(KeepBoard, null)
        .loaded("board", game);
      assert.isTrue(isEmpty(story));
      expect(story.model).toMatchObject({
        row: Row.Turning({ index: 0 }),
        sheet: false,
      });

      story
        .resolve(WaitForReveal, GameMessage.CompletedReveal())
        .emitted(GameEvents.ToggledTurning({ turning: false }))
        .expectExact(WaitBeforeSheet.make({ millis: 380 }), WaitForHop.make({ millis: 780 }));
      expect(story.model).toMatchObject({ row: Row.Typing(), hopping: true });

      story
        .resolve(WaitBeforeSheet, GameMessage.CompletedWaitBeforeSheet())
        .resolve(WaitForHop, GameMessage.CompletedHop());
      expect(story.model).toMatchObject({ hopping: false, sheet: true });
    }),
  );

  it.effect("opens the sheet at once for a Player who asked for less motion", () =>
    Effect.gen(function* () {
      const game = after("won", 1);
      const story = type(yield* opened(empty), "CREAK")
        .send(GameMessage.ChangedReducedMotion({ reduced: true }))
        .send(enter)
        .resolve(SendGuess, GameMessage.ScoredGuess({ game }))
        .expectExact(KeepBoard, WaitBeforeSheet.make({ millis: 0 }))
        .resolve(KeepBoard, null)
        .resolve(WaitBeforeSheet, GameMessage.CompletedWaitBeforeSheet());
      expect(story.model).toMatchObject({ row: Row.Typing(), hopping: false, sheet: true });
    }),
  );

  it.effect("keeps the row of an Unknown Word, because it spent none", () =>
    Effect.gen(function* () {
      const story = type(yield* opened(empty), "CREAK")
        .send(enter)
        .resolve(SendGuess, GameMessage.RefusedUnknownWord({ game: empty }))
        .resolve(KeepBoard, null)
        .resolve(WaitForShake, GameMessage.CompletedShake())
        .resolve(WaitWithNote, GameMessage.CompletedWaitWithNote());
      assert.strictEqual(word(story), "CREAK");
      expect(story.model.row).toEqual(Row.Typing());
    }),
  );

  it.effect("goes to the result when the Game turns out to be over", () =>
    Effect.gen(function* () {
      const story = type(yield* opened(empty), "CREAK")
        .send(enter)
        .resolve(SendGuess, GameMessage.FoundGameOver({ game: after("lost", 6) }))
        .resolve(KeepBoard, null);
      assert.isTrue(isEmpty(story));
      assert.isTrue(story.model.sheet);
    }),
  );

  it.effect("holds a note that came under the sheet until the sheet is away", () =>
    Effect.gen(function* () {
      const story = type(yield* opened(empty), "CREAK")
        .send(enter)
        .loaded("board", after("won", 1))
        .keepPending(SendGuess)
        .send(GameMessage.ClickedSeeResult())
        .resolve(SendGuess, GameMessage.FailedGuess({ reason: "Unexpected" }))
        .resolve(WaitWithNote, GameMessage.CompletedWaitWithNote());
      assert.strictEqual(story.model.note?.text, "Something went wrong.");

      story
        .send(GameMessage.RequestedCloseResultSheet())
        .resolve(WaitWithNote, GameMessage.CompletedWaitWithNote());
      expect(story.model.note).toBeNull();
    }),
  );

  it.effect("reads the board again only when asked", () =>
    Effect.gen(function* () {
      const story = yield* Story.make(Game, props);
      story
        .loadFailed("board", new Trouble({ reason: "Unreachable" }))
        .send(GameMessage.ClickedTryAgain())
        .expectExact(ReadBoardAgain.make({ track }))
        .resolve(ReadBoardAgain, Component.noop);
    }),
  );
});
