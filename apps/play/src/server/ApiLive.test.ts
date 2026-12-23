import { assert, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";
import { Api } from "#api/Api";
import { HealthLive } from "#server/ApiLive";

layer(Layer.mergeAll(HealthLive, HttpServer.layerServices))("GET /api/health", (it) => {
  it.effect("answers with the WordleX Day, which rolls over at 00:00 WIB", () =>
    Effect.gen(function* () {
      const client = yield* HttpApiTest.groups(Api, ["health"]);

      yield* TestClock.setTime(Date.parse("2026-08-27T16:59:59Z"));
      assert.deepStrictEqual(yield* client.health.check(), {
        data: { ok: true, day: "2026-08-27" },
      });

      yield* TestClock.adjust("1 second");
      assert.deepStrictEqual(yield* client.health.check(), {
        data: { ok: true, day: "2026-08-28" },
      });
    }),
  );
});
