import { dayEndsAt, type WordlexDay } from "@wordlex/domain/day";
import { type Track, TRACKS } from "@wordlex/domain/track";
import { Context, Effect, Layer, Redacted, Result } from "effect";
import { Mac, SecureRandom } from "effect/crypto";
import { Base64Url } from "effect/encoding";
import { HttpEffect, HttpServerRequest, HttpServerResponse } from "effect/http";
import { AppUrl, secret } from "#server/Settings";

/** A Game id, a dot, and its signature. */
const TOKEN = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([\w-]+)$/;

/** One cookie per Track, because a Player may have a Game open on each at once (ADR 0022). */
export const cookieName = ({ language, length }: Track) => `wordlex_game_${language}_${length}`;

const bytes = (text: string) => new TextEncoder().encode(text);

/**
 * The signed Game ids that anonymous play rests on (ADR 0022). A token only says that this server
 * issued it. Whether its Game is today's, and still nobody's, is for the query that uses it.
 */
export class GameTokens extends Context.Service<
  GameTokens,
  {
    /** The Game this browser holds a token for on one Track. */
    readonly held: (
      cookies: Readonly<Record<string, string>>,
      track: Track,
    ) => Effect.Effect<string | undefined>;
    /** Every Game this browser holds a token for. */
    readonly allHeld: (
      cookies: Readonly<Record<string, string>>,
    ) => Effect.Effect<ReadonlyArray<string>>;
    /**
     * Puts a token on this request's response. Call it after the transaction commits, or a
     * rollback leaves a browser with a token for a Game that does not exist.
     */
    readonly give: (
      daily: Track & { day: WordlexDay },
      gameId: string,
    ) => Effect.Effect<void, never, HttpServerRequest.HttpServerRequest>;
  }
>()("play/GameTokens") {
  static readonly layer = Layer.effect(
    GameTokens,
    Effect.gen(function* () {
      const mac = yield* Mac.Mac;
      const cookieSecret = yield* secret("COOKIE_SECRET");
      const { protocol } = yield* AppUrl;
      const key = yield* Mac.key(Mac.hmacSha256, bytes(Redacted.value(cookieSecret)));

      const held = Effect.fnUntraced(function* (
        cookies: Readonly<Record<string, string>>,
        track: Track,
      ) {
        const [, gameId = "", signature = ""] = TOKEN.exec(cookies[cookieName(track)] ?? "") ?? [];
        const tag = Base64Url.decode(signature);
        if (gameId === "" || Result.isFailure(tag)) return undefined;
        const signed = yield* mac.verify(key, tag.success, bytes(gameId)).pipe(Effect.orDie);
        return signed ? gameId : undefined;
      });

      return GameTokens.of({
        held,
        allHeld: (cookies) =>
          Effect.map(
            Effect.forEach(TRACKS, (track) => held(cookies, track)),
            (gameIds) => gameIds.filter((gameId) => gameId !== undefined),
          ),
        give: Effect.fnUntraced(function* (daily, gameId) {
          const tag = yield* mac.sign(key, bytes(gameId)).pipe(Effect.orDie);
          const cookie = HttpServerResponse.setCookie(
            cookieName(daily),
            `${gameId}.${Base64Url.encode(tag)}`,
            {
              httpOnly: true,
              sameSite: "lax",
              secure: protocol === "https:",
              path: "/",
              expires: dayEndsAt(daily.day),
            },
          );
          yield* HttpEffect.appendPreResponseHandler((_request, response) =>
            Effect.orDie(cookie(response)),
          );
        }),
      });
    }),
  ).pipe(Layer.provide(Mac.layerWebCrypto), Layer.provide(SecureRandom.layerWebCrypto));
}
