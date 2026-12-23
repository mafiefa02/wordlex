import { Layer } from "effect";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Api } from "#api/Api";
import {
  ApiBoundary,
  RequestDecodingLive,
  UnknownRoute,
  UnsupportedBody,
} from "#server/ApiBoundary";
import { Auth, AuthRoutes } from "#server/Auth";
import { DailyLive } from "#server/DailyHandlers";
import { Database } from "#server/Database";
import { GameLive } from "#server/GameHandlers";
import { GameTokens } from "#server/GameTokens";
import { HealthLive } from "#server/HealthHandlers";
import { MeLive } from "#server/MeHandlers";

const Handlers = Layer.mergeAll(HealthLive, DailyLive, GameLive, MeLive).pipe(
  Layer.provideMerge(RequestDecodingLive),
);

const Services = Auth.layer.pipe(
  Layer.provideMerge(GameTokens.layer),
  Layer.provideMerge(Database),
);

/** Everything under `/api`. It does not start without its whole environment. */
export const ApiLive = Layer.mergeAll(
  HttpApiBuilder.layer(Api).pipe(Layer.provide([Handlers, UnsupportedBody])),
  AuthRoutes,
  UnknownRoute,
).pipe(
  Layer.provide(ApiBoundary),
  // Shared by every request, so nothing in here may belong to one Player.
  HttpRouter.provideRequest(Services),
  Layer.provide([Services, HttpServer.layerServices]),
);
