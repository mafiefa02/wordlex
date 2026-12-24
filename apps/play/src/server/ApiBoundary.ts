import { ByteSize, Cause, Effect, Schema } from "effect";
import { HttpRouter, HttpServerError, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiMiddleware } from "effect/http-api";
import {
  InternalError,
  NotFound,
  OriginNotAllowed,
  RequestDecoding,
  RequestRejected,
  ValidationError,
} from "#api/Api";
import { AppUrl } from "#server/Settings";

/** A failure that no endpoint declares, in the same envelope as the ones they do (ADR 0023). */
const answer = <S extends Schema.ConstraintEncoder<unknown>>(
  schema: S,
  failure: S["Type"],
  status: number,
) => HttpServerResponse.jsonUnsafe(Schema.encodeSync(schema)(failure), { status });

const rejected = (status: number) =>
  answer(RequestRejected, RequestRejected.make({ message: "the request is not readable" }), status);

/**
 * What every route under `/api` does around its handler. Provide its layer to the routes. It does
 * not match on the path itself, because the router also accepts spellings such as `//api/game`.
 */
export const ApiBoundary = HttpRouter.middleware<{ handles: unknown }>()(
  Effect.map(
    AppUrl,
    ({ origin }) =>
      // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- the router's own signature
      (handler) =>
        HttpServerRequest.HttpServerRequest.pipe(
          // A cross-site form can POST here without a preflight, and one to `/api/game` would
          // replace the Game token of whoever opened the page (ADR 0022).
          Effect.flatMap((request) =>
            isWrite(request) && request.headers["origin"] !== origin
              ? Effect.succeed(foreignOrigin)
              : // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- as above
                handler,
          ),
          Effect.provideService(HttpServerRequest.MaxBodySize, ByteSize.mebibytes(1)),
          Effect.catchCauseIf((cause) => !Cause.hasInterruptsOnly(cause), failed),
          // Every answer depends on a cookie or carries the day's Answer, so no cache may keep one.
          Effect.map((response) =>
            HttpServerResponse.setHeaders(response, {
              "cache-control": "private, no-store",
              vary: "Cookie",
              ...response.headers,
            }),
          ),
        ),
  ),
).layer;

const foreignOrigin = answer(
  OriginNotAllowed,
  OriginNotAllowed.make({ message: "a write needs this app's own Origin" }),
  403,
);

const isWrite = ({ method }: HttpServerRequest.HttpServerRequest) =>
  method !== "GET" && method !== "HEAD" && method !== "OPTIONS";

/** The reason goes to the log and never to the Player. A body that broke off is not our error. */
const failed = Effect.fnUntraced(function* (cause: Cause.Cause<unknown>) {
  const [{ status }] = yield* HttpServerError.causeResponse(cause);
  if (status >= 400 && status < 500) return rejected(status);
  yield* Effect.logError("a request failed", cause);
  return answer(InternalError, InternalError.make({ message: "something went wrong" }), 500);
});

export const RequestDecodingLive = HttpApiMiddleware.layerSchemaErrorTransform(
  RequestDecoding,
  (error) =>
    Effect.gen(function* () {
      // The handler broke its own contract, which is not something the Player can fix.
      if (error.kind === "Body" || error.kind === "ResponseHeaders")
        return yield* Effect.die(error);
      const request = yield* HttpServerRequest.HttpServerRequest;
      return yield* Effect.fail(
        error.kind === "Payload" && !(yield* Effect.isSuccess(request.json))
          ? RequestRejected.make({ message: "the body is not JSON" })
          : ValidationError.make({ message: error.cause.message }),
      );
    }),
);

/** `HttpApi` answers a body of another content type itself, in plain text. */
export const UnsupportedBody = HttpRouter.middleware((handler) =>
  Effect.map(handler, (response) => (response.status === 415 ? rejected(415) : response)),
).layer;

const unknownRoute = Effect.map(HttpServerRequest.HttpServerRequest, ({ method, url }) =>
  answer(NotFound, NotFound.make({ message: `no route for ${method} ${url}` }), 404),
);

/**
 * `/api/*` that no endpoint takes. Without it the pages would answer, in HTML. `HEAD` is left out,
 * because the router answers it from the `GET` route only when nothing else takes it.
 */
export const UnknownRoute = HttpRouter.addAll(
  (["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const).map((method) =>
    HttpRouter.route(method, "/api/*", unknownRoute),
  ),
);
