import type { Track } from "@wordlex/domain/track";
import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import type { Board } from "#api/Api";
import {
  CopyResult,
  ResultSheetEvents,
  ResultSheetMessage,
  ResultSheetNoDeps,
  ShareCard,
  WaitWithCopyLabel,
  WatchOutsidePress,
} from "./ResultSheet.ts";
import { shareText } from "./share.ts";

const track = { language: "su", length: 5 } as const;
const guess: Board["guesses"][number] = {
  word: "manuk",
  marks: ["exact", "exact", "exact", "absent", "absent"],
};
const lost: Board = {
  day: "2026-12-04",
  status: "lost",
  guesses: Array.from({ length: 6 }, () => guess),
  answer: "manéh",
};
const won: Board = { ...lost, status: "won", guesses: [guess], answer: "manuk" };

const card = new File(["png"], "wordlex-su-5-2026-12-04.png", { type: "image/png" });
const button = (name: string) => HtmlLocator.role("button", { name });

const open = Effect.fnUntraced(function* (board: Board, next: Track | null = null) {
  const scene = yield* HtmlScene.make(ResultSheetNoDeps, { board, track, next, look: "sheet" });
  return scene.expectMount(WatchOutsidePress());
});

describe("ResultSheet", () => {
  it.effect("keeps the Answer of a lost Game until its WordleX Day is over", () =>
    Effect.gen(function* () {
      const scene = yield* open(lost);
      scene
        .loaded("card", card)
        .expect(HtmlLocator.role("heading"))
        .toHaveText("Out of guesses")
        .expect(Locator.text("manéh"))
        .toBeAbsent()
        .subscription('EndOfDay:"2026-12-04"', ResultSheetMessage.EndedDay())
        .expect(Locator.text("manéh"))
        .toExist();
    }),
  );

  it.effect("shows every row of the budget, spent or not", () =>
    Effect.gen(function* () {
      const scene = yield* open(won);
      scene
        .loaded("card", card)
        .expect(HtmlLocator.role("heading"))
        .toHaveText("Solved in 1")
        .expect(Locator.attr("data-mark"))
        .toHaveCount(5);
    }),
  );

  it.effect("shares the image once it is drawn, and says so when it cannot be", () =>
    Effect.gen(function* () {
      const scene = yield* open(won);
      scene
        .expect(button("Save image"))
        .toBeDisabled()
        .loaded("card", card)
        .click(button("Save image"))
        .expectExact(ShareCard.make({ card }))
        .resolve(ShareCard, Component.noop);

      const undrawn = yield* open(won);
      undrawn.loadFailed("card", "Undrawable").expect(button("Could not draw it")).toBeDisabled();
    }),
  );

  it.effect("leads to the next Track, or to sharing when there is none", () =>
    Effect.gen(function* () {
      const link = HtmlLocator.role("link", { name: /^Next/ });
      const scene = yield* open(won, { language: "su", length: 6 });
      scene
        .loaded("card", card)
        .expect(link)
        .toHaveText("Next: Sunda, 6 letters")
        .expect(link)
        .toHaveAttribute("href", "/?lang=su&length=6");

      const last = yield* open(won);
      last.loaded("card", card).expect(link).toBeAbsent();
    }),
  );

  it.effect("confirms a copy on the button itself", () =>
    Effect.gen(function* () {
      const scene = yield* open(won);
      scene
        .loaded("card", card)
        .click(button("Copy result"))
        .expectExact(CopyResult.make({ text: shareText(won, track) }))
        .resolve(CopyResult, ResultSheetMessage.CopiedResult())
        .expect(button("Copied"))
        .toExist()
        .resolve(WaitWithCopyLabel, ResultSheetMessage.CompletedWaitWithCopyLabel())
        .expect(button("Copy result"))
        .toExist();
    }),
  );

  it.effect("in place of the keyboard, has no copy of the board and nothing to close", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(ResultSheetNoDeps, {
        board: won,
        track,
        next: null,
        look: "inPlace",
      });
      scene
        .loaded("card", card)
        .expect(HtmlLocator.role("heading"))
        .toHaveText("Solved in 1")
        .expect(button("Save image"))
        .toExist()
        .expect(Locator.attr("data-mark"))
        .toHaveCount(0)
        .expect(button("Close"))
        .toBeAbsent();
    }),
  );

  it.effect("asks to close from its button and from a press outside", () =>
    Effect.gen(function* () {
      const scene = yield* open(won);
      scene
        .loaded("card", card)
        .click(button("Close"))
        .emitted(ResultSheetEvents.RequestedClose())
        .mounted(WatchOutsidePress, ResultSheetMessage.PressedOutside())
        .emitted(ResultSheetEvents.RequestedClose());
    }),
  );
});
