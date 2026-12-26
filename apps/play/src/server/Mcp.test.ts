import { expect } from "@effect/vitest";
import { wordlexDay } from "@wordlex/domain/day";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import {
  type Answer,
  ANSWER,
  browser,
  describeApi,
  uuid,
  WRONG_EN5,
} from "#server/testing/TestServer";

const HEADERS = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
};

/** The two ways a client talks to `/mcp`: with a handshake first, or with everything in each request. */
const HANDSHAKE = "2025-11-25";
const SESSIONLESS = "2026-07-28";
type Version = typeof HANDSHAKE | typeof SESSIONLESS;

const send = Effect.fnUntraced(function* (
  method: string,
  params: Record<string, unknown>,
  version: Version = HANDSHAKE,
) {
  const isSessionless = version === SESSIONLESS;
  const meta = {
    "io.modelcontextprotocol/protocolVersion": version,
    "io.modelcontextprotocol/clientCapabilities": {},
    "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
  };
  return yield* (yield* browser).post(
    "/mcp",
    { jsonrpc: "2.0", id: 1, method, params: isSessionless ? { ...params, _meta: meta } : params },
    {
      ...HEADERS,
      "mcp-protocol-version": version,
      ...(isSessionless
        ? {
            "mcp-method": method,
            ...(typeof params["name"] === "string" ? { "mcp-name": params["name"] } : {}),
          }
        : {}),
    },
  );
});

const resultOf = <A>(schema: Schema.Decoder<A>, { body }: Answer): A =>
  Schema.decodeUnknownSync(Schema.Struct({ result: schema }))(body).result;

const Called = Schema.Struct({
  isError: Schema.optionalKey(Schema.Boolean),
  structuredContent: Schema.optionalKey(Schema.Unknown),
  content: Schema.Array(Schema.Struct({ text: Schema.String })),
});

/** Every call is a request of its own, from a browser of its own: nothing but the arguments is kept. */
const call = Effect.fnUntraced(function* (name: string, args: unknown, version?: Version) {
  return resultOf(Called, yield* send("tools/call", { name, arguments: args }, version));
});

const Today = Schema.Struct({
  day: Schema.String,
  start_key: Schema.String,
  tracks: Schema.Array(Schema.Struct({ track: Schema.String, guesses: Schema.Int })),
});
const Played = Schema.Struct({
  outcome: Schema.optionalKey(Schema.String),
  game: Schema.optionalKey(Schema.String),
  share: Schema.optionalKey(Schema.String),
  board: Schema.Struct({
    status: Schema.String,
    answer: Schema.optionalKey(Schema.String),
    guesses_left: Schema.Int,
    guesses: Schema.Array(
      Schema.Struct({ word: Schema.String, marks: Schema.Array(Schema.String) }),
    ),
  }),
});

const today = Effect.map(call("get_today", {}), ({ structuredContent }) =>
  Schema.decodeUnknownSync(Today)(structuredContent),
);
const played = ({ structuredContent }: typeof Called.Type) =>
  Schema.decodeUnknownSync(Played)(structuredContent);

const start = (start_key: string, track = "en-5", version?: Version) =>
  call("start_game", { track, start_key }, version);
const guess = (game: string, word: string, version?: Version) =>
  call("send_guess", { game, word }, version);

const newGame = (track = "en-5") =>
  Effect.gen(function* () {
    const { start_key } = yield* today;
    const { game = "" } = played(yield* start(start_key, track));
    return { start_key, game };
  });

const count = (table: "game" | "guess" | "unknown_word_attempt") =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return (yield* sql`select * from ${sql(table)}`).length;
  });

describeApi("/mcp, as a connection", (test) => {
  test("opens for a client that shakes hands, and gives it no session to remember", () =>
    Effect.gen(function* () {
      const response = yield* send("initialize", {
        protocolVersion: HANDSHAKE,
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("mcp-session-id")).toBeNull();
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(response.body).toMatchObject({
        id: 1,
        result: { protocolVersion: HANDSHAKE, serverInfo: { name: "wordlex" } },
      });

      const initialized = yield* (yield* browser).post(
        "/mcp",
        { jsonrpc: "2.0", method: "notifications/initialized" },
        { ...HEADERS, "mcp-protocol-version": HANDSHAKE },
      );
      expect(initialized.status).toBe(202);
    }));

  test("offers its newest handshake revision to a client that asks for an unknown one", () =>
    Effect.gen(function* () {
      const response = yield* send("initialize", {
        protocolVersion: "1999-01-01",
        capabilities: {},
        clientInfo: { name: "test", version: "1" },
      });
      expect(response.body).toMatchObject({ result: { protocolVersion: HANDSHAKE } });
    }));

  test("opens for a client that never shakes hands", () =>
    Effect.gen(function* () {
      const response = yield* send("server/discover", {}, SESSIONLESS);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ result: { supportedVersions: [SESSIONLESS] } });
    }));

  for (const version of [HANDSHAKE, SESSIONLESS] as const) {
    test(`lists the same three tools in ${version}`, () =>
      Effect.gen(function* () {
        const Tools = Schema.Struct({
          tools: Schema.Array(Schema.Struct({ name: Schema.String })),
        });
        const { tools } = resultOf(Tools, yield* send("tools/list", {}, version));
        expect(tools.map(({ name }) => name).toSorted()).toEqual([
          "get_today",
          "send_guess",
          "start_game",
        ]);
      }));
  }

  // One POST that carried many Guesses would be a cheaper flood than `/api/guess` allows.
  test("refuses a batch", () =>
    Effect.gen(function* () {
      const ping = { jsonrpc: "2.0", id: 1, method: "ping" };
      const response = yield* (yield* browser).post("/mcp", [ping, ping], HEADERS);
      expect(response.status).toBe(400);
    }));

  test("refuses a web page of another site, and a body over 64 KiB", () =>
    Effect.gen(function* () {
      const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
      const page = yield* browser;
      const foreign = { ...HEADERS, origin: "https://evil.example" };
      expect((yield* page.post("/mcp", list, foreign)).status).toBe(403);
      const huge = { ...list, params: { padding: "x".repeat(100_000) } };
      expect(yield* page.post("/mcp", huge, HEADERS)).not.toMatchObject({
        body: { result: expect.anything() },
      });
    }));
});

describeApi("/mcp, playing a Game", (test) => {
  test("lists the Tracks that are open, and only those", () =>
    Effect.gen(function* () {
      const { day, tracks } = yield* today;
      expect(day).toBe(wordlexDay());
      // The Tracks of the test words that have an Answer Pool.
      expect(tracks).toEqual([
        { track: "en-5", guesses: 6 },
        { track: "id-5", guesses: 6 },
        { track: "su-5", guesses: 6 },
        { track: "jv-7", guesses: 8 },
      ]);
    }));

  for (const version of [HANDSHAKE, SESSIONLESS] as const) {
    test(`plays from the start to a win in ${version}, and tells the Answer only then`, () =>
      Effect.gen(function* () {
        const { start_key } = yield* today;
        const started = yield* start(start_key, "su-5", version);
        const { game = "", board } = played(started);
        expect(board).toMatchObject({ status: "playing", guesses: [], guesses_left: 6 });

        const wrong = yield* guess(game, "manuk", version);
        expect(played(wrong)).toMatchObject({
          outcome: "scored",
          board: {
            status: "playing",
            guesses_left: 5,
            guesses: [{ word: "manuk", marks: ["exact", "exact", "exact", "absent", "absent"] }],
          },
        });
        for (const before of [started, wrong]) {
          expect(JSON.stringify(before)).not.toMatch(/answer|share|man[eé]h/);
        }

        const { outcome, board: won, share = "" } = played(yield* guess(game, "manéh", version));
        expect(outcome).toBe("scored");
        expect(won).toMatchObject({ status: "won", answer: "manéh", guesses_left: 0 });
        expect(share).toContain("Basa Sunda, 5 letters");
        expect(share).toContain("2/6");
        expect(share).toContain("lang=su");
        expect(share.toLowerCase()).not.toMatch(/man[eé]h|manuk/);
      }));
  }

  test("loses after the last Guess, and then spends nothing more", () =>
    Effect.gen(function* () {
      const { game } = yield* newGame();
      for (const word of WRONG_EN5) yield* guess(game, word);
      const after = played(yield* guess(game, ANSWER.en5));
      expect(after).toMatchObject({
        outcome: "game_over",
        board: { status: "lost", answer: ANSWER.en5, guesses_left: 0 },
      });
      expect(after.share).toContain("X/6");
      expect(yield* count("guess")).toBe(6);
    }));

  test("records an Unknown Word and spends no Guess on it", () =>
    Effect.gen(function* () {
      const { game } = yield* newGame();
      expect(played(yield* guess(game, "zzzzz"))).toMatchObject({
        outcome: "unknown_word",
        board: { guesses: [], guesses_left: 6 },
      });
      expect(yield* count("unknown_word_attempt")).toBe(1);
    }));

  test("tells the assistant what is wrong with a word of the wrong length", () =>
    Effect.gen(function* () {
      const { game } = yield* newGame();
      const refused = yield* guess(game, "toolong");
      expect(refused.isError).toBe(true);
      expect(refused.content[0]?.text).toContain("5 letters");
      expect(yield* count("guess")).toBe(0);
    }));
});

describeApi("/mcp, when a call is sent again", (test) => {
  test("never starts a second Game, one after the other or at once", () =>
    Effect.gen(function* () {
      const { start_key } = yield* today;
      const calls = [start(start_key), start(start_key), start(start_key)];
      const answers = yield* Effect.all(calls, { concurrency: "unbounded" });
      const again = yield* start(start_key);
      const games = new Set([...answers, again].map((it) => played(it).game));
      expect(games.size).toBe(1);
      expect(yield* count("game")).toBe(1);
    }));

  test("never spends a second Guess, one after the other or at once", () =>
    Effect.gen(function* () {
      const { game } = yield* newGame();
      const calls = [guess(game, "creak"), guess(game, "CREAK"), guess(game, "creak")];
      yield* Effect.all(calls, { concurrency: "unbounded" });
      yield* guess(game, "beast");
      const again = played(yield* guess(game, "creak"));
      expect(again.board.guesses.map(({ word }) => word)).toEqual(["creak", "beast"]);
      expect(yield* count("guess")).toBe(2);
    }));

  test("answers a retry of the winning Guess with the win", () =>
    Effect.gen(function* () {
      const { game } = yield* newGame();
      yield* guess(game, ANSWER.en5);
      expect(played(yield* guess(game, ANSWER.en5))).toMatchObject({
        outcome: "scored",
        board: { status: "won" },
        share: expect.stringContaining("1/6"),
      });
    }));

  // The same rule as `/api/game`: whoever holds the key alone cannot take over a Game in play.
  test("does not hand out a Game that has Guesses to whoever has its start_key", () =>
    Effect.gen(function* () {
      const { start_key, game } = yield* newGame();
      yield* guess(game, "creak");
      const refused = yield* start(start_key);
      expect(refused.isError).toBe(true);
      expect(JSON.stringify(refused)).not.toContain(game);
      expect(yield* count("game")).toBe(1);
    }));

  test("starts a Game on each Track with one start_key", () =>
    Effect.gen(function* () {
      const { start_key } = yield* today;
      const en = played(yield* start(start_key, "en-5"));
      const su = played(yield* start(start_key, "su-5"));
      expect(en.game).not.toBe(su.game);
      expect(yield* count("game")).toBe(2);
    }));
});

describeApi("/mcp, and who may do what", (test) => {
  // A language model that makes up a uuid makes the one another model made up.
  test("refuses a start_key that the server did not make", () =>
    Effect.gen(function* () {
      const { start_key, game } = yield* newGame();
      const signature = start_key.slice(start_key.indexOf("."));
      for (const made of [uuid(), `${uuid()}${signature}`, game.replace("en-5.", ""), ""]) {
        expect((yield* start(made, "su-5")).isError).toBe(true);
      }
      expect(yield* count("game")).toBe(1);
    }));

  test("refuses a `game` that is forged, or moved to another Track", () =>
    Effect.gen(function* () {
      const { start_key, game } = yield* newGame();
      yield* start(start_key, "su-5");
      const signature = game.slice(game.lastIndexOf("."));
      const forged = [`en-5.${uuid()}${signature}`, game.replace("en-5", "su-5"), start_key, "x"];
      for (const made of forged) {
        expect((yield* guess(made, "manuk")).isError).toBe(true);
      }
      expect(yield* count("guess")).toBe(0);
    }));

  test("ignores the session of a signed-in Player, and marks its Games as an assistant's", () =>
    Effect.gen(function* () {
      const me = yield* browser;
      yield* me.signIn();
      const { start_key } = yield* today;
      const params = { name: "start_game", arguments: { track: "en-5", start_key } };
      yield* me.post("/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params }, HEADERS);
      yield* me.post("/api/game", { language: "en", length: 5 });

      const sql = yield* SqlClient.SqlClient;
      const games = yield* sql`
        select player_id is null as anonymous,
          uuid_extract_version(idempotency_key) = 8 as "byAssistant"
        from game order by anonymous
      `;
      expect(games).toEqual([
        { anonymous: false, byAssistant: false },
        { anonymous: true, byAssistant: true },
      ]);
    }));
});
