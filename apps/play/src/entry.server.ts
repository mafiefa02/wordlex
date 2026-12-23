import { themeInitScript } from "@wordlex/ui/theme";
import { Layer } from "effect";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";
import { App } from "#App";
import { AppRoute } from "#routes";
import { ApiLive } from "#server/ApiLive";
import { InProcessHttpClient } from "#server/InProcessHttpClient";
import { Logging } from "#server/Logging";

const Pages = layerHttp(App, {
  routes: AppRoute,
  budget: "300 millis",
  // The theme script runs before first paint, so a Player who chose light never sees dark flash.
  document: (page) =>
    document({ ...page, head: `<script>${themeInitScript}</script>${page.head}` }),
}).pipe(Layer.provide(InProcessHttpClient));

/** The whole deployable: `/api/*` and every page. HtmlServerVite serves it in dev and builds it. */
export default Layer.mergeAll(ApiLive, Pages).pipe(Layer.provideMerge(Logging));

/** No page is prerendered: each one depends on the day and on the Player. */
export const prerender: ReadonlyArray<string> = [];
