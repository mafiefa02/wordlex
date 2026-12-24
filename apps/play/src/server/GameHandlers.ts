import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";
import { Api, IdempotencyKeyRequired } from "#api/Api";
import { startGame } from "#server/StartGame";
import { submitGuess } from "#server/SubmitGuess";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Only a uuid will do. On `/api/game` the key is a credential, and a readable one such as
 * `start:en:5` would hand one Player's Game to everyone else on that Track (ADR 0024).
 */
const requireKey = ({ "idempotency-key": key }: { readonly "idempotency-key": string }) =>
  UUID.test(key)
    ? Effect.succeed(key)
    : Effect.fail(
        IdempotencyKeyRequired.make({
          message: "this write needs an Idempotency-Key header holding a uuid",
        }),
      );

export const GameLive = HttpApiBuilder.group(Api, "game", (handlers) =>
  handlers
    .handle(
      "start",
      Effect.fnUntraced(function* ({ headers, payload }) {
        const key = yield* requireKey(headers);
        return { data: { game: yield* startGame(payload, key) } };
      }),
    )
    .handle(
      "guess",
      Effect.fnUntraced(function* ({ headers, payload: { word, ...track } }) {
        const key = yield* requireKey(headers);
        return { data: yield* submitGuess(track, word, key) };
      }),
    ),
);
