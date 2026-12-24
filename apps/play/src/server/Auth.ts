import { betterAuth, type BetterAuthOptions } from "better-auth";
import { Config, Context, Effect, Exit, Layer, Option, Redacted, Schema, Scope } from "effect";
import { Cookies, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { SqlClient } from "effect/sql";
import { CamelCasePlugin, Kysely, PostgresDialect, type PostgresPoolClient } from "kysely";
import { awardBadges } from "#server/Badges";
import { GameTokens } from "#server/GameTokens";
import { claimTodaysGames, playerFor } from "#server/Players";
import { AppUrl, secret } from "#server/Settings";

/**
 * The app's own connection pool, in the shape the sign-in library can use. Its tables have
 * snake_case columns, and `CamelCasePlugin` translates the names both ways.
 */
const makeKysely = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const run = Effect.runPromiseWith(yield* Effect.context());
  const connect = async () => {
    const lease = Scope.makeUnsafe();
    const connection = await run(Scope.provide(sql.reserve, lease));
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the raw result is `{ command, rowCount, rows }`, but the driver types it as unknown
    return {
      query: (text: string, parameters: ReadonlyArray<unknown>) =>
        run(connection.executeRaw(text, parameters)),
      release: () => void run(Scope.close(lease, Exit.void)),
    } as PostgresPoolClient;
  };
  return new Kysely({
    dialect: new PostgresDialect({ pool: { connect, end: () => Promise.resolve(), options: {} } }),
    plugins: [new CamelCasePlugin()],
  });
});

/**
 * What happens the moment a session is created: the Account gets its Player, today's anonymous
 * Games in this browser move to that Player (ADR 0027), and those Games earn their Badges. A
 * failure is logged, because none of this may stop someone from signing in.
 */
const onSignIn = Effect.fn("onSignIn")(
  function* (accountId: string, cookieHeader: string) {
    const tokens = yield* GameTokens;
    const playerId = yield* playerFor(accountId);
    yield* tokens.allHeld(Cookies.parseHeader(cookieHeader)).pipe(
      Effect.flatMap((gameIds) => claimTodaysGames(playerId, gameIds)),
      Effect.flatMap((claimed) =>
        claimed.length > 0 ? Effect.asVoid(awardBadges(playerId)) : Effect.void,
      ),
      Effect.catchCause((cause) =>
        Effect.logError("could not carry today's Games over on sign-in", cause),
      ),
    );
  },
  Effect.catchCause((cause) => Effect.logError("could not mint a Player on sign-in", cause)),
);

/**
 * How the sign-in library is configured. The tests build a second instance from the same options,
 * because no test can follow Google's redirect.
 */
export const authOptions = Effect.gen(function* () {
  const url = yield* AppUrl;
  const cookieDomain = yield* Config.option(Config.NonEmptyString("AUTH_COOKIE_DOMAIN"));
  const run = Effect.runPromiseWith(yield* Effect.context<SqlClient.SqlClient | GameTokens>());

  return {
    appName: "WordleX",
    baseURL: url.origin,
    secret: Redacted.value(yield* secret("BETTER_AUTH_SECRET")),
    // Each step commits on its own. `onSignIn` runs on another connection, and would not see an
    // Account that was still inside a transaction.
    database: { db: yield* makeKysely, type: "postgres", transaction: false },
    socialProviders: {
      google: {
        clientId: yield* Config.NonEmptyString("GOOGLE_CLIENT_ID"),
        clientSecret: Redacted.value(
          yield* Config.schema(Schema.Redacted(Schema.NonEmptyString), "GOOGLE_CLIENT_SECRET"),
        ),
      },
    },
    // Only deleting an Account asks for a fresh session, and signing in again is its only
    // confirmation (ADR 0025).
    session: { freshAge: 60 * 5 },
    // `player.account_id` becomes null and everything the Player did stays (ADR 0020).
    user: { deleteUser: { enabled: true } },
    advanced: {
      useSecureCookies: url.protocol === "https:",
      ...(Option.isSome(cookieDomain)
        ? { crossSubDomainCookies: { enabled: true, domain: cookieDomain.value } }
        : {}),
    },
    databaseHooks: {
      session: {
        create: {
          after: ({ userId }, context) =>
            run(
              onSignIn(
                userId,
                context?.headers?.get("cookie") ?? context?.request?.headers.get("cookie") ?? "",
              ),
            ),
        },
      },
    },
  } satisfies BetterAuthOptions;
});

/** The signed-in identity. The sign-in library calls it a user (see CONTEXT.md). */
export type Account = {
  id: string;
  name: string;
  email: string;
  image?: string | null | undefined;
};

export class Auth extends Context.Service<
  Auth,
  {
    /** Answers `/api/auth/*`. */
    readonly handle: (request: Request) => Promise<Response>;
    /**
     * The Account this request is signed in as. It asks the database every time, on a connection
     * of its own, so never ask inside a transaction.
     */
    readonly account: Effect.Effect<
      Account | undefined,
      never,
      HttpServerRequest.HttpServerRequest
    >;
  }
>()("play/Auth") {
  static readonly layer = Layer.effect(
    Auth,
    Effect.gen(function* () {
      const auth = betterAuth(yield* authOptions);
      return Auth.of({
        handle: auth.handler,
        account: Effect.gen(function* () {
          const { headers } = yield* HttpServerRequest.HttpServerRequest;
          const session = yield* Effect.promise(() =>
            auth.api.getSession({ headers: new Headers(headers) }),
          );
          return session?.user;
        }),
      });
    }),
  );
}

/**
 * Signing in, signing out, and Google's redirect back (ADR 0025). The one part of the API that
 * does not answer in the envelope, because the sign-in library defines these bodies (ADR 0023).
 */
export const AuthRoutes = HttpRouter.use((router) =>
  Effect.gen(function* () {
    const auth = yield* Auth;
    const { origin } = yield* AppUrl;
    const handler = Effect.gen(function* () {
      const { method, headers, url, arrayBuffer } = yield* HttpServerRequest.HttpServerRequest;
      // On our own address and not the `Host` header, so a spoofed one cannot decide where a
      // Player is sent back to. The body is read here, where the size limit applies.
      const ours = new Request(`${origin}${url}`, {
        method,
        headers,
        ...(method === "POST" ? { body: yield* arrayBuffer } : {}),
      });
      return HttpServerResponse.fromWeb(yield* Effect.promise(() => auth.handle(ours)));
    });
    yield* router.add("GET", "/api/auth/*", handler);
    yield* router.add("POST", "/api/auth/*", handler);
  }),
);
