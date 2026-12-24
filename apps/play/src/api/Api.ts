import type { Mark } from "@wordlex/domain/mark";
import { LANGUAGES, LENGTHS } from "@wordlex/domain/track";
import { Effect, Schema, SchemaTransformation } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware } from "effect/http-api";

const Language = Schema.Literals(LANGUAGES);
const Length = Schema.Literals(LENGTHS);
export const Track = Schema.Struct({ language: Language, length: Length });
const GameStatus = Schema.Literals(["playing", "won", "lost", "abandoned"]);

/** Today's Daily on one Track, and where this Player stands on it. */
export const Board = Schema.Struct({
  day: Schema.String,
  /** A Player with no Game on this Track yet reads as `playing` with no Guesses. */
  status: GameStatus,
  guesses: Schema.Array(
    Schema.Struct({
      word: Schema.String,
      marks: Schema.Array(Schema.Literals(["exact", "present", "absent"] satisfies Array<Mark>)),
    }),
  ),
  /** Present only once the Game is over (ADR 0003). */
  answer: Schema.optionalKey(Schema.String),
});
export type Board = typeof Board.Type;

/** Every Track today. It says how each Game stands, not what was typed. */
export const Today = Schema.Struct({
  day: Schema.String,
  tracks: Schema.Array(
    Schema.Struct({
      ...Track.fields,
      /** False for a Track with no Answer Pool, which has no Daily. */
      available: Schema.Boolean,
      status: GameStatus,
      guesses: Schema.Int,
    }),
  ),
});
export type Today = typeof Today.Type;

const Badge = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  description: Schema.String,
});

/** An Unknown Word is a success: nothing was scored and no row was spent (ADR 0009). */
export const Submitted = Schema.Union([
  Schema.Struct({
    outcome: Schema.Literal("scored"),
    game: Board,
    /** What this Guess earned. A retry comes back without it, so read `me.profile` as well. */
    badges: Schema.optionalKey(Schema.Array(Badge)),
  }),
  Schema.Struct({ outcome: Schema.Literal("unknown_word"), word: Schema.String, game: Board }),
]);

export const Profile = Schema.Struct({
  player: Schema.Struct({ id: Schema.String }),
  account: Schema.Struct({
    name: Schema.String,
    email: Schema.String,
    image: Schema.NullOr(Schema.String),
  }),
  streak: Schema.Struct({ current: Schema.Int, longest: Schema.Int }),
  badges: Schema.Array(
    Schema.Struct({
      ...Badge.fields,
      awardedAt: Schema.String,
      /** Null until the Player has been shown it. */
      seenAt: Schema.NullOr(Schema.String),
    }),
  ),
});

/** The WordleX Days with at least one Guess, oldest first, and the Games per language. */
export const History = Schema.Struct({
  days: Schema.Array(
    Schema.Struct({
      day: Schema.String,
      counts: Schema.Struct({
        en: Schema.optionalKey(Schema.Int),
        id: Schema.optionalKey(Schema.Int),
        su: Schema.optionalKey(Schema.Int),
        jv: Schema.optionalKey(Schema.Int),
        af: Schema.optionalKey(Schema.Int),
      }),
    }),
  ),
});

const Health = Schema.Struct({ ok: Schema.Literal(true), day: Schema.String });

/** Every success is `{ data }` (ADR 0023). */
const data = <Data extends Schema.Constraint>(schema: Data) => Schema.Struct({ data: schema });

/**
 * One failure of ADR 0023. It is `{ error: { code, message } }` on the wire, and
 * `{ _tag: code, message }` in code, so a caller branches on it with `Effect.catchTag`.
 */
const failure = <const Code extends string>(code: Code, status: number) =>
  Schema.Struct({
    error: Schema.Struct({ code: Schema.Literal(code), message: Schema.String }),
  }).pipe(
    Schema.decodeTo(
      Schema.TaggedStruct(code, { message: Schema.String }),
      SchemaTransformation.transform({
        decode: ({ error }) => ({ _tag: error.code, message: error.message }),
        encode: ({ _tag, message }) => ({ error: { code: _tag, message } }),
      }),
    ),
    Schema.annotate({ httpApiStatus: status }),
  );

/** The request does not match the endpoint's schema. */
export const ValidationError = failure("VALIDATION_ERROR", 400);
/** The word is not `length` characters of a-z. It is never recorded (ADR 0009). */
export const MalformedWord = failure("MALFORMED_WORD", 400);
/** A write came without a uuid in `Idempotency-Key` (ADR 0024). */
export const IdempotencyKeyRequired = failure("IDEMPOTENCY_KEY_REQUIRED", 400);
/** The body could not be read at all, such as malformed JSON. */
export const RequestRejected = failure("REQUEST_REJECTED", 400);
/** There is no Game to add a Guess to. `game.start` makes one, once the Player asks to play (ADR 0022). */
export const NoGameToken = failure("NO_GAME_TOKEN", 401);
export const NotSignedIn = failure("NOT_SIGNED_IN", 401);
export const OriginNotAllowed = failure("ORIGIN_NOT_ALLOWED", 403);
export const NotFound = failure("NOT_FOUND", 404);
/** The key came back with a different request from the one it named (ADR 0024). */
export const IdempotencyKeyReused = failure("IDEMPOTENCY_KEY_REUSED", 422);
/** The reason is in the log, never in the response. */
export const InternalError = failure("INTERNAL_ERROR", 500);
/** That Track has no Answer Pool, so it has no Daily. */
export const TrackUnavailable = failure("TRACK_UNAVAILABLE", 503);
export const DatabaseUnavailable = failure("DATABASE_UNAVAILABLE", 503);

/** The one failure that carries a board, so that the ending needs no second request. */
export const GameOver = Schema.Struct({
  error: Schema.Struct({
    code: Schema.Literal("GAME_OVER"),
    message: Schema.String,
    details: Schema.Struct({ game: Board }),
  }),
}).pipe(
  Schema.decodeTo(
    Schema.TaggedStruct("GAME_OVER", { message: Schema.String, game: Schema.toType(Board) }),
    SchemaTransformation.transform({
      decode: ({ error }) => ({
        _tag: error.code,
        message: error.message,
        game: error.details.game,
      }),
      encode: ({ _tag, message, game }) => ({ error: { code: _tag, message, details: { game } } }),
    }),
  ),
  Schema.annotate({ httpApiStatus: 409 }),
);

/** Turns a request that the schemas refuse into the envelope. */
export class RequestDecoding extends HttpApiMiddleware.Service<RequestDecoding>()(
  "play/RequestDecoding",
  { error: [ValidationError, RequestRejected] },
) {}

/**
 * Hold a uuid from `crypto.randomUUID()`. Make one when the Player forms the intent, and send the
 * same one on every retry of it. On `game.start` it is a credential (ADR 0024).
 *
 * The server refuses a missing key itself, so that a malformed body is reported before it.
 */
const IdempotentWrite = {
  "idempotency-key": Schema.String.pipe(Schema.withDecodingDefaultKey(Effect.succeed(""))),
};

const HealthGroup = HttpApiGroup.make("health").add(
  HttpApiEndpoint.get("check", "/api/health", {
    success: data(Health),
    error: DatabaseUnavailable,
  }),
);

/** Reads. They never create a Game. */
const DailyGroup = HttpApiGroup.make("daily").add(
  HttpApiEndpoint.get("today", "/api/daily", { success: data(Today) }),
  HttpApiEndpoint.get("board", "/api/daily/:language/:length", {
    params: Track.fields,
    success: data(Schema.Struct({ game: Board })),
    error: TrackUnavailable,
  }),
);

const GameGroup = HttpApiGroup.make("game").add(
  /** Pressing Play. It starts a Game or resumes the one this Player has. */
  HttpApiEndpoint.post("start", "/api/game", {
    headers: IdempotentWrite,
    payload: Track,
    success: data(Schema.Struct({ game: Board })),
    error: [IdempotencyKeyRequired, IdempotencyKeyReused, TrackUnavailable],
  }),
  HttpApiEndpoint.post("guess", "/api/guess", {
    headers: IdempotentWrite,
    payload: Schema.Struct({
      ...Track.fields,
      // Bounded because folding a megabyte of Unicode is free work for anyone (ADR 0010).
      word: Schema.String.check(Schema.isMaxLength(32)),
    }),
    success: data(Submitted),
    error: [
      IdempotencyKeyRequired,
      IdempotencyKeyReused,
      MalformedWord,
      NoGameToken,
      GameOver,
      TrackUnavailable,
    ],
  }),
);

/** A signed-in Player's own history. */
const MeGroup = HttpApiGroup.make("me").add(
  HttpApiEndpoint.get("profile", "/api/me", { success: data(Profile), error: NotSignedIn }),
  HttpApiEndpoint.get("history", "/api/me/history", { success: data(History), error: NotSignedIn }),
  HttpApiEndpoint.post("markBadgesSeen", "/api/me/badges/seen", {
    success: data(Schema.Struct({ seen: Schema.Int })),
    error: NotSignedIn,
  }),
);

/**
 * The contract alone. The browser imports this file, so it holds no handlers.
 *
 * `/api/auth/*` is not here: it answers in the shape of the sign-in library (ADR 0023). Any
 * endpoint can also fail with `ORIGIN_NOT_ALLOWED`, `NOT_FOUND` or `INTERNAL_ERROR`, which
 * `src/server/ApiBoundary.ts` sends.
 */
export class Api extends HttpApi.make("play")
  .add(HealthGroup, DailyGroup, GameGroup, MeGroup)
  .middleware(RequestDecoding) {}
