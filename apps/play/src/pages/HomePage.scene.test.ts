import { describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { HealthUnavailable } from "#queries/GetHealth";
import { HomePage, RefetchHealth } from "./HomePage.ts";

const status = HtmlLocator.role("status");
const checkAgain = HtmlLocator.role("button", { name: "Check again" });

describe("HomePage", () => {
  it.effect("shows the day the API answers with, and asks again on request", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(HomePage, {});
      scene
        .expect(status)
        .toHaveText("Checking the API…")
        .loaded("health", { ok: true, day: "2026-08-28" })
        .expect(status)
        .toHaveText("Today is 2026-08-28.")
        .click(checkAgain)
        .expectExact(RefetchHealth)
        .resolve(RefetchHealth, Component.noop);
    }),
  );

  it.effect("says so when the API does not answer", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(HomePage, {});
      scene
        .loadFailed("health", new HealthUnavailable({ cause: "offline" }))
        .expect(HtmlLocator.role("alert"))
        .toHaveText("The API did not answer.");
    }),
  );
});
