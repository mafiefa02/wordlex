import { NodeServices } from "@effect/platform-node";
import { PgClient } from "@effect/sql-pg";
import { layer } from "@effect/vitest";
import type { Language, Length } from "@wordlex/domain/track";
import { betterAuth } from "better-auth";
import {
  ConfigProvider,
  Context,
  Effect,
  Layer,
  Random,
  Redacted,
  References,
  Schema,
  type Scope,
} from "effect";
import { Digest } from "effect/crypto";
import { HttpRouter } from "effect/http";
import { Reactivity } from "effect/reactivity";
import { SqlClient, type SqlError } from "effect/sql";
import { Board } from "#api/Api";
import { ApiLive } from "#server/ApiLive";
import { authOptions } from "#server/Auth";
import { Database } from "#server/Database";
import { GameTokens } from "#server/GameTokens";
import { McpLive } from "#server/McpLive";
import { migrate } from "#server/Migrations";

/**
 * `db-test` in `docker-compose.yml`. Written down here and never read from the environment,
 * because every test truncates the database, and a `DATABASE_URL` left in a shell could name the
 * one you develop against.
 */
const TEST_DATABASE_URL = "postgresql://postgres:postgres@localhost:5433/postgres";

export const ORIGIN = "http://localhost:3001";

/** None of these is a secret, and Google is never reached. */
export const TestConfig = ConfigProvider.layer(
  ConfigProvider.fromUnknown({
    DATABASE_URL: TEST_DATABASE_URL,
    BETTER_AUTH_URL: ORIGIN,
    BETTER_AUTH_SECRET: "wordlex-test-auth-secret-0123456789",
    COOKIE_SECRET: "wordlex-test-cookie-secret-0123456789",
    GOOGLE_CLIENT_ID: "test-google-client-id",
    GOOGLE_CLIENT_SECRET: "test-google-client-secret",
  }),
);

/**
 * The test database, held by one test file at a time. Files run at once and share the database, so
 * a lock makes them take turns. It also separates two worktrees that run their tests at once.
 * Postgres drops the lock with the connection.
 */
export const TestDatabase = Layer.effectDiscard(
  Effect.gen(function* () {
    const session = yield* PgClient.makeClient({ url: Redacted.make(TEST_DATABASE_URL) });
    yield* session`select pg_advisory_lock(20260827)`;
  }).pipe(
    Effect.tapCause(() =>
      Effect.logError("Start the test database: docker compose up -d --wait db-test"),
    ),
  ),
).pipe(
  Layer.provideMerge(PgClient.layer({ url: Redacted.make(TEST_DATABASE_URL) })),
  Layer.provideMerge(Layer.mergeAll(Reactivity.layer, NodeServices.layer, Digest.layerWebCrypto)),
);

/** Takes the database back to before its first migration, whoever ran them. */
export const emptyDatabase = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`drop extension if exists pg_cron cascade`;
  yield* sql`drop schema if exists drizzle cascade`;
  yield* sql`drop schema public cascade`;
  yield* sql`create schema public`;
});

/** Starts over when the last run left something that cannot be migrated. */
const migratedDatabase = Effect.catch(migrate, () => Effect.andThen(emptyDatabase, migrate));

type Seed = {
  language: Language;
  length: Length;
  word: string;
  display?: string;
  in_answer_pool?: true;
};

/**
 * Exactly one word per Track is in its Answer Pool, so the picker has no choice and a test knows
 * today's Answer. Indonesian-6 is missing on purpose: it is the Track without a Daily.
 */
const WORDS: ReadonlyArray<Seed> = [
  { language: "en", length: 5, word: "steal", in_answer_pool: true },
  { language: "en", length: 5, word: "creak" },
  { language: "en", length: 5, word: "sells" },
  { language: "en", length: 5, word: "sassy" },
  { language: "en", length: 5, word: "beast" },
  { language: "en", length: 5, word: "humid" },
  { language: "en", length: 5, word: "seven" },
  // The Answer is shown as it is spelled, not as it is folded (ADR 0004).
  { language: "su", length: 5, word: "maneh", display: "manéh", in_answer_pool: true },
  { language: "su", length: 5, word: "manuk" },
  { language: "id", length: 5, word: "makan", in_answer_pool: true },
  { language: "id", length: 5, word: "minum" },
  { language: "jv", length: 7, word: "makanan", in_answer_pool: true },
  { language: "jv", length: 7, word: "kawanan" },
];

export const ANSWER = { en5: "steal", su5: "maneh", jv7: "makanan" } as const;

/** Six wrong Guesses: exactly the budget of a 5-Tile Track. */
export const WRONG_EN5 = ["creak", "sells", "sassy", "beast", "humid", "seven"] as const;

const reset = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    truncate table word, daily, game, guess, unknown_word_attempt, badge_award, player,
      "user", session, account, verification cascade
  `;
  yield* Effect.forEach(
    WORDS,
    ({ display, in_answer_pool = false, ...row }) =>
      sql`insert into word ${sql.insert({ ...row, display: display ?? row.word, in_answer_pool })}`,
    { discard: true },
  );
});

/** The real API behind its web handler, and a way to sign in without Google. */
class TestServer extends Context.Service<
  TestServer,
  {
    readonly fetch: (request: Request) => Effect.Effect<Response>;
    readonly signIn: (cookie: string, email?: string) => Effect.Effect<Response>;
  }
>()("play/testing/TestServer") {
  static readonly layer = Layer.effect(
    TestServer,
    Effect.gen(function* () {
      const { handler } = yield* Effect.acquireRelease(
        Effect.sync(() =>
          HttpRouter.toWebHandler(
            Layer.merge(ApiLive, McpLive).pipe(
              Layer.provide([TestConfig, Layer.succeed(References.MinimumLogLevel, "Error")]),
            ),
            { disableLogger: true },
          ),
        ),
        ({ dispose }) => Effect.promise(dispose),
      );

      // The server's own options with another way to start a session, so the secret, the cookies,
      // the tables and the sign-in hook under test are the real ones.
      const auth = betterAuth({
        ...(yield* authOptions),
        socialProviders: {},
        emailAndPassword: { enabled: true },
      });
      const password = "correct-horse-battery-staple";
      const signIn = Effect.fnUntraced(function* (cookie: string, email?: string) {
        const headers = new Headers({ cookie });
        if (email !== undefined) {
          return yield* Effect.promise(() =>
            auth.api.signInEmail({ body: { email, password }, headers, asResponse: true }),
          );
        }
        const name = `player-${yield* Random.nextIntBetween(0, 1_000_000_000)}`;
        return yield* Effect.promise(() =>
          auth.api.signUpEmail({
            body: { email: `${name}@wordlex.test`, name, password },
            headers,
            asResponse: true,
          }),
        );
      });

      return TestServer.of({ fetch: (request) => Effect.promise(() => handler(request)), signIn });
    }),
  );
}

const TestLive = TestServer.layer.pipe(
  Layer.provideMerge(GameTokens.layer),
  Layer.provideMerge(Database),
  Layer.provideMerge(Layer.effectDiscard(migratedDatabase)),
  Layer.provideMerge(TestDatabase),
  Layer.provide(TestConfig),
);

export type Answer = { status: number; headers: Headers; body: unknown };

/** Headers for a write that must reuse a key. */
export const withKey = (key: string) => ({ origin: ORIGIN, "idempotency-key": key });

const Session = Schema.Struct({ user: Schema.Struct({ email: Schema.String }) });

/**
 * One browser. It keeps the cookies it is given and sends them back, which is the whole of what
 * makes a Game resumable (ADR 0022). Two of these are two browsers.
 *
 * A POST carries our own Origin and a new `Idempotency-Key`. A case that passes headers replaces
 * both.
 */
export const browser = Effect.gen(function* () {
  const server = yield* TestServer;
  const cookies: Record<string, string> = {};
  const cookieHeader = () =>
    Object.entries(cookies)
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  const keep = (response: Response) => {
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = ""] = cookie.split(";");
      cookies[pair.slice(0, pair.indexOf("="))] = pair.slice(pair.indexOf("=") + 1);
    }
  };
  const send = Effect.fnUntraced(function* (path: string, init: RequestInit) {
    const headers = new Headers({ cookie: cookieHeader() });
    new Headers(init.headers).forEach((value, name) => headers.set(name, value));
    const response = yield* server.fetch(new Request(`${ORIGIN}${path}`, { ...init, headers }));
    keep(response);
    const text = yield* Effect.promise(() => response.text());
    const body: unknown = text === "" ? undefined : JSON.parse(text);
    return { status: response.status, headers: response.headers, body } satisfies Answer;
  });

  return {
    cookies,
    get: (path: string) => send(path, { method: "GET" }),
    head: (path: string) => send(path, { method: "HEAD" }),
    post: (path: string, payload: unknown, headers: Record<string, string> = withKey(uuid())) =>
      send(path, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: typeof payload === "string" ? payload : JSON.stringify(payload),
      }),
    /** Signs in with the Games this browser already has. A new Account when `email` is absent. */
    signIn: Effect.fnUntraced(function* (as?: string) {
      const response = yield* server.signIn(cookieHeader(), as);
      keep(response);
      const { user } = yield* Effect.orDie(
        Schema.decodeUnknownEffect(Session)(yield* Effect.promise(() => response.json())),
      );
      return user.email;
    }),
  };
});

// oxlint-disable-next-line effecttsgo/crypto-random-uuid -- a key per press, as a browser makes one
export const uuid = () => crypto.randomUUID();

/** What a 200 carries, checked against the contract. */
export const dataOf = <A>(schema: Schema.Decoder<A>, { body }: Answer): A =>
  Schema.decodeUnknownSync(Schema.Struct({ data: schema }))(body).data;

export const boardOf = (answer: Answer): Board =>
  dataOf(Schema.Struct({ game: Board }), answer).game;

export const failureOf = ({ body }: Answer) =>
  Schema.decodeUnknownSync(
    Schema.Struct({
      error: Schema.Struct({
        code: Schema.String,
        message: Schema.String,
        details: Schema.optionalKey(Schema.Unknown),
      }),
    }),
  )(body).error;

type Requirements = Layer.Success<typeof TestLive> | Scope.Scope;

/** Cases against the real API and a real Postgres. Each starts with an empty database. */
export const describeApi = (
  name: string,
  cases: (
    test: (title: string, run: () => Effect.Effect<void, SqlError.SqlError, Requirements>) => void,
  ) => void,
) =>
  layer(TestLive, { timeout: "2 minutes", excludeTestServices: true })(name, (it) => {
    cases((title, run) => it.effect(title, () => Effect.andThen(reset, Effect.suspend(run))));
  });
