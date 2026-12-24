import { expect } from "@effect/vitest";
import { wordlexDay } from "@wordlex/domain/day";
import type { Track } from "@wordlex/domain/track";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { History, Profile, Submitted } from "#api/Api";
import { BADGES } from "#server/Badges";
import {
  ANSWER,
  type Answer,
  browser,
  dataOf,
  describeApi,
  failureOf,
} from "#server/testing/TestServer";

const EN5 = { language: "en", length: 5 } as const;

const badgesOf = (response: Answer) => {
  const submitted = dataOf(Submitted, response);
  return submitted.outcome === "scored" ? submitted.badges : undefined;
};

/** Signs in, plays today's English-5 Daily and wins it. */
const winToday = Effect.gen(function* () {
  const me = yield* browser;
  yield* me.signIn();
  yield* me.post("/api/game", EN5);
  const won = yield* me.post("/api/guess", { ...EN5, word: ANSWER.en5 });
  return { me, won };
});

describeApi("a Player's own history", (test) => {
  test("counts a Streak of one from today's win", () =>
    Effect.gen(function* () {
      const { me } = yield* winToday;
      const profile = dataOf(Profile, yield* me.get("/api/me"));
      expect(profile.streak).toEqual({ current: 1, longest: 1 });
    }));

  test("has no Streak from a Game that was lost", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.signIn();
      yield* me.post("/api/game", EN5);
      yield* me.post("/api/guess", { ...EN5, word: "creak" });

      const profile = dataOf(Profile, yield* me.get("/api/me"));
      expect(profile.streak).toEqual({ current: 0, longest: 0 });
    }));

  test("does not count a day where Play was pressed and nothing typed", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.signIn();
      yield* me.post("/api/game", EN5);

      expect(dataOf(History, yield* me.get("/api/me/history")).days).toEqual([]);
    }));

  test("counts one day per language played", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.signIn();
      yield* me.post("/api/game", EN5);
      yield* me.post("/api/guess", { ...EN5, word: "creak" });
      yield* me.post("/api/game", { language: "su", length: 5 });
      yield* me.post("/api/guess", { language: "su", length: 5, word: ANSWER.su5 });

      expect(dataOf(History, yield* me.get("/api/me/history")).days).toEqual([
        { day: wordlexDay(), counts: { en: 1, su: 1 } },
      ]);
    }));

  test("refuses every route to anyone who is not signed in", () =>
    Effect.gen(function* () {
      const nobody = yield* browser;
      const refused = [
        yield* nobody.get("/api/me"),
        yield* nobody.get("/api/me/history"),
        yield* nobody.post("/api/me/badges/seen", {}),
      ];
      expect(refused.map(({ status }) => status)).toEqual([401, 401, 401]);
      expect(refused.map((response) => failureOf(response).code)).toEqual([
        "NOT_SIGNED_IN",
        "NOT_SIGNED_IN",
        "NOT_SIGNED_IN",
      ]);
    }));
});

describeApi("Badges", (test) => {
  test("awards them on the Guess that ends the Game", () =>
    Effect.gen(function* () {
      const { won } = yield* winToday;
      expect(dataOf(Submitted, won).game.status).toBe("won");
      expect(badgesOf(won)?.map(({ id }) => id)).toEqual(["first-win", "first-win-en"]);
      expect(badgesOf(won)?.[0]).toEqual({
        id: "first-win",
        name: expect.any(String),
        description: expect.any(String),
      });
    }));

  test("awards nothing to an anonymous Player", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.post("/api/game", EN5);
      const won = yield* me.post("/api/guess", { ...EN5, word: ANSWER.en5 });
      expect(dataOf(Submitted, won).game.status).toBe("won");
      expect(badgesOf(won)).toBeUndefined();
    }));

  test("shows them in the profile, unseen until they have been shown", () =>
    Effect.gen(function* () {
      const { me } = yield* winToday;
      const Seen = Schema.Struct({ seen: Schema.Int });

      const before = dataOf(Profile, yield* me.get("/api/me")).badges;
      expect(before.map(({ id }) => id)).toEqual(["first-win", "first-win-en"]);
      expect(before.every(({ seenAt }) => seenAt === null)).toBe(true);

      expect(dataOf(Seen, yield* me.post("/api/me/badges/seen", {}))).toEqual({ seen: 2 });

      const after = dataOf(Profile, yield* me.get("/api/me")).badges;
      expect(after.every(({ seenAt }) => seenAt !== null)).toBe(true);
      // Nothing left to mark, and saying so twice is not an error.
      expect(dataOf(Seen, yield* me.post("/api/me/badges/seen", {}))).toEqual({ seen: 0 });
    }));

  test("awards one about playing without waiting for a Game to end", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.signIn();

      /** Starts a Track and spends one Guess on it, without finishing it. */
      const play = Effect.fnUntraced(function* (track: Track, word: string) {
        yield* me.post("/api/game", track);
        const played = yield* me.post("/api/guess", { ...track, word });
        expect(dataOf(Submitted, played).game.status).toBe("playing");
        return (badgesOf(played) ?? []).map(({ id }) => id);
      });

      expect(yield* play(EN5, "creak")).toEqual([]);
      expect(yield* play({ language: "id", length: 5 }, "minum")).toEqual([]);
      expect(yield* play({ language: "su", length: 5 }, "manuk")).toEqual([]);
      expect(yield* play({ language: "jv", length: 7 }, "kawanan")).toEqual(["all-four-in-a-day"]);
    }));

  test("has a row for every Badge the code can award, and no others", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const defined = yield* sql`select id, name, description from badge order by id`;
      const inCode = BADGES.map(({ id, name, description }) => ({ id, name, description }));
      expect(inCode.toSorted((a, b) => (a.id < b.id ? -1 : 1))).toEqual(defined);
    }));
});
