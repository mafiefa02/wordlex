import { fold } from "@wordlex/domain/fold";
import { Context, Effect, Layer, Redacted, Result } from "effect";
import { Digest, Mac, SecureRandom } from "effect/crypto";
import { Base64Url, Hex } from "effect/encoding";
import { secret } from "#server/Settings";

const bytes = (text: string) => new TextEncoder().encode(text);

/** A uuid, a dot, and its signature. */
const START_KEY = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([\w-]+)$/;

/**
 * 16 bytes as a uuid of version 8, the version for a program's own use. Browsers make version 4,
 * so this is what tells an assistant's Games apart in the database (ADR 0033).
 */
const uuidV8 = (source: Uint8Array) => {
  const hex = Hex.encode(
    source.map((byte, at) =>
      at === 6 ? (byte & 0x0f) | 0x80 : at === 8 ? (byte & 0x3f) | 0x80 : byte,
    ),
  );
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
};

/**
 * The Idempotency-Keys of a Player whose assistant plays for them. A language model cannot make a
 * random uuid: it repeats the ones it has read, and on starting a Game the key is a credential
 * (ADR 0024). So the server makes both keys, and the model only copies.
 */
export class AssistantKeys extends Context.Service<
  AssistantKeys,
  {
    /** A new start key: a random Idempotency-Key, signed so that a made-up one is refused. */
    readonly mint: Effect.Effect<string>;
    /** The Idempotency-Key inside a start key, or undefined if this server did not make it. */
    readonly read: (startKey: string) => Effect.Effect<string | undefined>;
    /** One key per word of a Game, so that sending a word again is always a retry. */
    readonly forGuess: (gameId: string, word: string) => Effect.Effect<string>;
  }
>()("play/AssistantKeys") {
  static readonly layer = Layer.effect(
    AssistantKeys,
    Effect.gen(function* () {
      const mac = yield* Mac.Mac;
      const digest = yield* Digest.Digest;
      const random = yield* SecureRandom.SecureRandom;
      const cookieSecret = yield* secret("COOKIE_SECRET");
      const key = yield* Mac.key(Mac.hmacSha256, bytes(Redacted.value(cookieSecret)));
      // The same secret signs Game tokens. The prefix keeps either one from passing as the other.
      const signed = (uuid: string) => bytes(`assistant-start:${uuid}`);

      return AssistantKeys.of({
        mint: Effect.gen(function* () {
          const uuid = uuidV8(yield* random.randomBytes(16));
          const tag = yield* mac.sign(key, signed(uuid)).pipe(Effect.orDie);
          return `${uuid}.${Base64Url.encode(tag)}`;
        }),
        read: Effect.fnUntraced(function* (startKey) {
          const [, uuid = "", signature = ""] = START_KEY.exec(startKey) ?? [];
          const tag = Base64Url.decode(signature);
          if (uuid === "" || Result.isFailure(tag)) return undefined;
          const isOurs = yield* mac.verify(key, tag.success, signed(uuid)).pipe(Effect.orDie);
          return isOurs ? uuid : undefined;
        }),
        forGuess: (gameId, word) =>
          Effect.map(digest.digest(Digest.sha256, bytes(`${gameId} ${fold(word)}`)), (hash) =>
            uuidV8(hash.slice(0, 16)),
          ),
      });
    }),
  ).pipe(
    Layer.provide([Mac.layerWebCrypto, Digest.layerWebCrypto]),
    Layer.provide(SecureRandom.layerWebCrypto),
  );
}
