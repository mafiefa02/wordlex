import { Effect, Predicate, Schema } from "effect";
import { HttpClientError } from "effect/http";

/**
 * What a Player is told when a request fails. The API's own messages are written for a log (ADR
 * 0023), so they are never shown.
 */
export const TROUBLE = {
  /** Nobody can say whether the request landed: it may be the answer that was lost. */
  Unreachable: "Could not reach the game.",
  TrackUnavailable: "No words for this Track yet.",
  GameTaken: "That Game is already being played.",
  BoardExpired: "This board has expired. Refresh for the next Daily.",
  Unexpected: "Something went wrong.",
} as const;

export const TroubleReason = Schema.Literals([
  "Unreachable",
  "TrackUnavailable",
  "GameTaken",
  "BoardExpired",
  "Unexpected",
]);

export class Trouble extends Schema.TaggedError<Trouble>()("Trouble", { reason: TroubleReason }) {}

const Envelope = Schema.Struct({ error: Schema.Struct({ code: Schema.String }) });

/** True for a failure of our own that the contract does not declare, such as `INTERNAL_ERROR`. */
const isOurs = ({ response }: HttpClientError.HttpClientError) =>
  response === undefined
    ? Effect.succeed(false)
    : response.json.pipe(
        Effect.map(Schema.is(Envelope)),
        Effect.orElseSucceed(() => false),
      );

/** Turns any failure of the typed client into the one thing the game does about it. */
export const toTrouble = Effect.fnUntraced(function* (error: object) {
  if (Predicate.isTagged(error, "TRACK_UNAVAILABLE")) {
    return new Trouble({ reason: "TrackUnavailable" });
  }
  if (Predicate.isTagged(error, "IDEMPOTENCY_KEY_REUSED")) {
    return new Trouble({ reason: "GameTaken" });
  }
  // A page of HTML from a gateway is no answer. An envelope is one, even when it is a 500.
  if (HttpClientError.isHttpClientError(error) && !(yield* isOurs(error))) {
    return new Trouble({ reason: "Unreachable" });
  }
  if (Schema.isSchemaError(error)) return new Trouble({ reason: "Unreachable" });
  return new Trouble({ reason: "Unexpected" });
});
