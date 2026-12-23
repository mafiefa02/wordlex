// Signs in on this machine without Google, and prints the session cookie.
//
//   pnpm db:session ['wordlex_game_en_5=…']
//
// The argument is the browser's own cookies, whose Games then move to the Account (ADR 0027). No
// tool can follow Google's redirect, so this starts a session with a password instead, as the API
// tests do. The secret, the tables and the sign-in hook are the server's own.
import { NodeRuntime } from "@effect/platform-node";
import { betterAuth } from "better-auth";
import { Config, Console, Effect, Layer, Redacted } from "effect";
import { authOptions } from "../src/server/Auth.ts";
import { Database } from "../src/server/Database.ts";
import { GameTokens } from "../src/server/GameTokens.ts";

const cookie = process.argv.slice(2).find((arg) => arg !== "--") ?? "";

const program = Effect.gen(function* () {
  const { host, hostname } = new URL(Redacted.value(yield* Config.Redacted("DATABASE_URL")));
  if (hostname !== "localhost" && hostname !== "127.0.0.1") {
    return yield* Effect.die(`This makes up an Account, and ${host} is not on this machine.`);
  }
  const auth = betterAuth({
    ...(yield* authOptions),
    socialProviders: {},
    emailAndPassword: { enabled: true },
  });
  const response = yield* Effect.promise(() =>
    auth.api.signUpEmail({
      body: {
        name: "Ayu Lestari",
        email: `ayu.${Date.now()}@wordlex.test`,
        password: "correct-horse-battery-staple",
      },
      headers: new Headers({ cookie }),
      asResponse: true,
    }),
  );
  const [session] = response.headers.getSetCookie();
  return yield* Console.log(session?.split(";")[0] ?? `No session: ${response.status}`);
});

NodeRuntime.runMain(Effect.provide(program, GameTokens.layer.pipe(Layer.provideMerge(Database))));
