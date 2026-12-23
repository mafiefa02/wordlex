import { Effect, Layer } from "effect";
import {
  FetchHttpClient,
  HttpClient,
  HttpClientRequest,
  HttpEffect,
  HttpRouter,
} from "effect/http";

/** Hands each request to the router this app is served from. */
const Fetch = Layer.effect(
  FetchHttpClient.Fetch,
  Effect.map(
    HttpRouter.HttpRouter,
    // `asHttpEffect` runs per request: this layer is built before every route is registered.
    (router): typeof globalThis.fetch =>
      (input, init) =>
        // oxlint-disable-next-line effecttsgo/any-unknown-in-error-context -- the router's own signature
        HttpEffect.toWebHandler(router.asHttpEffect())(new Request(input, init)),
  ),
);

/**
 * Answers the API calls of a server render without a network round trip, so the page uses the same
 * typed client on both sides and never needs to know its own address.
 */
export const InProcessHttpClient = Layer.effect(
  HttpClient.HttpClient,
  Effect.map(
    HttpClient.HttpClient,
    HttpClient.mapRequest(HttpClientRequest.prependUrl("http://localhost")),
  ),
).pipe(Layer.provide(FetchHttpClient.layer), Layer.provide(Fetch));
