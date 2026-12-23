import { wordlexDay } from "@wordlex/domain/day";
import { DateTime, Effect, Layer } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import { Api } from "#api/Api";

export const HealthLive = HttpApiBuilder.group(Api, "health", (handlers) =>
  handlers.handle("check", () =>
    Effect.map(DateTime.nowAsDate, (now) => ({
      data: { ok: true as const, day: wordlexDay(now) },
    })),
  ),
);

export const ApiLive = HttpApiBuilder.layer(Api).pipe(
  Layer.provide([HealthLive, HttpServer.layerServices]),
);
