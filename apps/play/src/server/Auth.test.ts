import { expect } from "@effect/vitest";
import { previousDay, wordlexDay } from "@wordlex/domain/day";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { History, Profile } from "#api/Api";
import { claimTodaysGames } from "#server/Players";
import {
  ANSWER,
  boardOf,
  browser,
  dataOf,
  describeApi,
  failureOf,
  uuid,
} from "#server/testing/TestServer";

const EN5 = { language: "en", length: 5 } as const;

describeApi("signing in", (test) => {
  test("mints a Player and answers GET /api/me as them", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      expect((yield* me.get("/api/me")).status).toBe(401);

      const email = yield* me.signIn();

      const response = yield* me.get("/api/me");
      expect(response.status).toBe(200);
      const profile = dataOf(Profile, response);
      expect(profile.account.email).toBe(email);
      expect(profile.player.id).toEqual(expect.any(String));
    }));

  test("carries over the Game this browser played today", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.post("/api/game", EN5);
      yield* me.post("/api/guess", { ...EN5, word: "creak" });

      yield* me.signIn();

      expect(dataOf(History, yield* me.get("/api/me/history")).days).toEqual([
        { day: wordlexDay(), counts: { en: 1 } },
      ]);
    }));

  test("awards the Badges of a Game won just before signing in", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.post("/api/game", EN5);
      yield* me.post("/api/guess", { ...EN5, word: ANSWER.en5 });

      yield* me.signIn();

      const { badges, streak } = dataOf(Profile, yield* me.get("/api/me"));
      expect(streak.current).toBe(1);
      expect(badges.map(({ id }) => id)).toEqual(["first-win", "first-win-en"]);
    }));

  test("counts one person once for a word they typed before and after signing in", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.post("/api/game", EN5);
      yield* me.post("/api/guess", { ...EN5, word: "zzzzz" });
      yield* me.signIn();
      yield* me.post("/api/guess", { ...EN5, word: "zzzzz" });

      // The weight of a Candidate, as ADR 0009 defines it.
      const sql = yield* SqlClient.SqlClient;
      const [typed] = yield* sql`
        select count(distinct coalesce(game.player_id, game.id))::int as people,
          count(game.player_id)::int as signed_in
        from unknown_word_attempt join game on game.id = game_id where word = 'zzzzz'
      `;
      expect(typed).toEqual({ people: 1, signed_in: 1 });
    }));

  test("keeps the Account's own Game when both have played the same Daily", () =>
    Effect.gen(function* () {
      const laptop = yield* browser;
      const email = yield* laptop.signIn();
      yield* laptop.post("/api/game", EN5);
      yield* laptop.post("/api/guess", { ...EN5, word: "creak" });

      const phone = yield* browser;
      yield* phone.post("/api/game", EN5);
      yield* phone.post("/api/guess", { ...EN5, word: "sells" });
      yield* phone.signIn(email);

      // One Game on that Daily, not two, and the phone's is still nobody's.
      expect(dataOf(History, yield* phone.get("/api/me/history")).days).toEqual([
        { day: wordlexDay(), counts: { en: 1 } },
      ]);
      const sql = yield* SqlClient.SqlClient;
      expect(yield* sql`select 1 from game where player_id is null`).toHaveLength(1);

      // And it is the laptop's Guess that survived, not the phone's.
      const board = boardOf(yield* laptop.get("/api/daily/en/5"));
      expect(board.guesses.map(({ word }) => word)).toEqual(["creak"]);
    }));

  test("carries nothing over for a browser that has not played", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.signIn();
      expect(dataOf(History, yield* me.get("/api/me/history")).days).toEqual([]);
    }));

  test("stops the Game token working once nobody is signed in", () =>
    Effect.gen(function* () {
      const owner = yield* browser;
      yield* owner.signIn();
      yield* owner.post("/api/game", EN5);
      yield* owner.post("/api/guess", { ...EN5, word: "creak" });

      // The same browser after signing out: the Game token is still in the jar.
      const after = yield* browser;
      after.cookies["wordlex_game_en_5"] = owner.cookies["wordlex_game_en_5"]!;

      const refused = yield* after.post("/api/guess", { ...EN5, word: "sells" });
      expect(refused.status).toBe(401);
      expect(failureOf(refused).code).toBe("NO_GAME_TOKEN");

      // And the board reads as untouched rather than showing the Player's Guesses.
      expect(boardOf(yield* after.get("/api/daily/en/5")).guesses).toEqual([]);

      // Pressing Play starts a fresh anonymous Game rather than taking that one.
      yield* after.post("/api/game", EN5);
      const sql = yield* SqlClient.SqlClient;
      expect(yield* sql`select 1 from game`).toHaveLength(2);
    }));

  test("leaves yesterday's Game alone", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const [stale] = yield* sql<{ id: string }>`
        with yesterday as (
          insert into daily ${sql.insert({ ...EN5, day: previousDay(wordlexDay()), word: ANSWER.en5 })}
          returning id
        )
        insert into game (daily_id, idempotency_key) select id, ${uuid()} from yesterday
        returning id
      `;
      const [mine] = yield* sql<{ id: string }>`insert into player default values returning id`;

      expect(yield* claimTodaysGames(mine!.id, [stale!.id])).toEqual([]);
      expect(yield* sql`select player_id from game where id = ${stale!.id}`).toEqual([
        { player_id: null },
      ]);
    }));

  test("sends a Player to Google, and back to this app's own address", () =>
    Effect.gen(function* () {
      const response = yield* (yield* browser).post("/api/auth/sign-in/social", {
        provider: "google",
        callbackURL: "/en/5",
      });
      expect(response.status).toBe(200);
      const redirect = new URL(String(Object(response.body).url));
      expect(redirect.origin).toBe("https://accounts.google.com");
      expect(redirect.searchParams.get("redirect_uri")).toBe(
        "http://localhost:3001/api/auth/callback/google",
      );
    }));

  test("signs out", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.signIn();
      expect((yield* me.post("/api/auth/sign-out", {})).status).toBe(200);
      expect((yield* me.get("/api/me")).status).toBe(401);
    }));
});

describeApi("deleting an Account", (test) => {
  test("unlinks the Player and keeps everything they played", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.signIn();
      yield* me.post("/api/game", EN5);
      yield* me.post("/api/guess", { ...EN5, word: "creak" });
      const { id: playerId } = dataOf(Profile, yield* me.get("/api/me")).player;

      const deleted = yield* me.post("/api/auth/delete-user", {});
      expect(deleted.status).toBe(200);

      // The Account is gone, and so is the session it was holding.
      const sql = yield* SqlClient.SqlClient;
      expect(yield* sql`select 1 from "user"`).toHaveLength(0);
      expect((yield* me.get("/api/me")).status).toBe(401);

      // The Player survives, unlinked, with their Games (ADR 0020).
      expect(yield* sql`select account_id from player where id = ${playerId}`).toEqual([
        { account_id: null },
      ]);
      expect(yield* sql`select 1 from game where player_id = ${playerId}`).toHaveLength(1);
    }));
});
