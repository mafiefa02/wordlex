import { afterEach, expect, layer, vi } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { BoardSnapshots } from "#game/BoardSnapshots";
import { answered, ScriptedApi } from "#testing/ScriptedApi";
import { SignOut } from "./AccountControl.ts";

const Live = SignOut.layer.pipe(Layer.provideMerge(ScriptedApi.layer));

afterEach(() => vi.unstubAllGlobals());

layer(Live, { buildPerTest: true })("signing out", (it) => {
  it.effect.each([answered({ success: true }), "lost" as const])(
    "clears the saved boards and loads the page again, whatever the API says",
    (answer) =>
      Effect.gen(function* () {
        const steps: Array<string> = [];
        vi.stubGlobal("location", { reload: () => steps.push("reload") });
        const api = yield* ScriptedApi;
        api.willAnswer(answer);

        yield* SignOut.make().effect.pipe(
          Effect.provideService(BoardSnapshots, {
            clear: Effect.sync(() => steps.push("clear")),
          }),
        );
        expect(steps).toEqual(["clear", "reload"]);
        expect(api.asked.map(({ path }) => path)).toEqual(["/api/auth/sign-out"]);
      }),
  );
});
