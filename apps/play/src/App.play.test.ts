import { wordlexDay } from "@wordlex/domain/day";
import { TRACKS } from "@wordlex/domain/track";
import { expect, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { TestClock } from "effect/testing";
import { Router } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";
import { App } from "#App";
import type { Board } from "#api/Api";
import { AppRoute, trackHref } from "#routes";
import { answered, failed, ScriptedApi } from "#testing/ScriptedApi";
import { today } from "#testing/today";

const day = wordlexDay();
const empty: Board = { day, status: "playing", guesses: [] };
const won: Board = {
  ...empty,
  status: "won",
  guesses: [{ word: "steal", marks: ["exact", "exact", "exact", "exact", "exact"] }],
  answer: "steal",
};
const link = (name: string | RegExp) => HtmlLocator.role("link", { name });
const next = link(/^Next/);

/** The whole page on English 5, signed out, with every board empty. */
const open = Effect.fnUntraced(function* (
  answer: Parameters<ScriptedApi["Service"]["alwaysAnswers"]>[1],
) {
  const api = yield* ScriptedApi;
  api.alwaysAnswers("/api/daily", answer);
  api.alwaysAnswers("/api/me", failed(401, "NOT_SIGNED_IN"));
  for (const { language, length } of TRACKS) {
    api.alwaysAnswers(`/api/daily/${language}/${length}`, answered({ game: empty }));
  }
  return yield* HtmlPlay.make(App, Router.props(AppRoute));
});
type Page = Effect.Success<ReturnType<typeof open>>;

const winWithSteal = Effect.fnUntraced(function* (page: Page) {
  const api = yield* ScriptedApi;
  api.willAnswer(answered({ outcome: "scored", game: won }));
  for (const key of ["s", "t", "e", "a", "l", "Enter"]) yield* page.press(key);
});

const Page = Layer.mergeAll(
  ScriptedApi.layer,
  Router.memory({ routes: AppRoute, url: trackHref({ language: "en", length: 5 }) }),
).pipe(Layer.provideMerge(TestHost.layer()));

layer(Page, { buildPerTest: true })("the Tracks of today", (it) => {
  it.effect("shows a finishing Guess once its row has turned, and keeps it on another Track", () =>
    Effect.gen(function* () {
      const page = yield* open(answered(today()));
      yield* page.expect(Locator.text(`0 of ${TRACKS.length}`)).toExist();
      yield* winWithSteal(page);
      yield* page.expect(link("English, 5 letters, 1 of 6 guesses used")).toExist();
      yield* page.expect(Locator.text(`0 of ${TRACKS.length}`)).toExist();

      yield* TestClock.adjust("1100 millis");
      yield* page.expect(link("English, 5 letters, solved in 1")).toExist();
      yield* page.expect(Locator.text(`1 of ${TRACKS.length}`)).toExist();
      yield* page.expect(next).toHaveText("Next: English, 6 letters");
      // The browser's half of a link: `BrowserRouter` turns the click into this.
      yield* (yield* Router.Router).navigate(trackHref({ language: "en", length: 6 }));
      yield* page
        .expect(link("English, 6 letters, not played"))
        .toHaveAttribute("aria-current", "true");
      yield* page.expect(link("English, 5 letters, solved in 1")).toExist();

      const { asked } = yield* ScriptedApi;
      expect(asked.filter(({ path }) => path === "/api/daily")).toHaveLength(1);
    }),
  );

  it.effect("offers no other Track after the last one", () =>
    Effect.gen(function* () {
      const page = yield* open(
        answered(
          today(({ language, length }) =>
            language === "en" && length === 5 ? {} : { status: "lost", guesses: length + 1 },
          ),
        ),
      );
      yield* winWithSteal(page);
      yield* TestClock.adjust("1100 millis");
      yield* page.expect(Locator.text("Solved in 1")).toExist();
      yield* page.expect(Locator.text(`${TRACKS.length} of ${TRACKS.length}`)).toExist();
      yield* page.expect(next).toBeAbsent();
    }),
  );

  it.effect.each<[string, Parameters<typeof open>[0]]>([
    ["the API does not answer", "lost" as const],
    [
      "the answer is of an earlier WordleX Day",
      answered({ ...today(() => ({ status: "won", guesses: 3 })), day: "2026-01-01" }),
    ],
  ])("is a list of plain links when %s", ([, answer]) =>
    Effect.gen(function* () {
      const page = yield* open(answer);
      yield* page
        .expect(link("Basa Sunda, 7 letters"))
        .toHaveAttribute("href", "/?lang=su&length=7");
      yield* page.expect(Locator.text(/\d of \d/)).toBeAbsent();
    }),
  );

  it.effect("gives Enter back to the board after a Track is chosen", () =>
    Effect.gen(function* () {
      const page = yield* open(answered(today()));
      const sunda = link("Basa Sunda, 5 letters, not played");
      yield* page.focus(sunda);
      yield* page.click(sunda);
      yield* page.expect(sunda).toBeFocused(false);
    }),
  );
});
