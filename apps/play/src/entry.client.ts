import { Effect, Layer } from "effect";
import { FetchHttpClient } from "effect/http";
import { KeyValueStore } from "effect/persistence";
import { Router } from "effect/ui";
import { BrowserRouter, HtmlHydrate } from "effect/ui/html";
import { App } from "#App";
import { BoardSnapshots } from "#game/BoardSnapshots";
import { AppRoute } from "#routes";

/** A browser can refuse storage by throwing. The game then runs without saved boards. */
const Storage = KeyValueStore.layerStorage(() => window.localStorage).pipe(
  Layer.catchCause(() => KeyValueStore.layerMemory),
);

const Main = HtmlHydrate.hydrate(
  App,
  Router.props(AppRoute),
  document.getElementById("app")!,
  JSON.parse(document.getElementById("state")!.textContent),
).pipe(
  Layer.provide([
    // A Track always opens as the server has it, so Back brings back nothing that was typed.
    BrowserRouter.layer({ routes: AppRoute, restore: false }),
    FetchHttpClient.layer,
    BoardSnapshots.layer.pipe(Layer.provide(Storage)),
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
