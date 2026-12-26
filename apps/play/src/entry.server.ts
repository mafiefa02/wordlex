import { themeInitScript } from "@wordlex/ui/theme";
import { Effect, Layer } from "effect";
import { layerHttp } from "effect/ui/html/HtmlServerHttp";
import { document } from "virtual:effect/ui/document";
import { App } from "#App";
import { AppRoute } from "#routes";
import { ApiLive } from "#server/ApiLive";
import { InProcessHttpClient } from "#server/InProcessHttpClient";
import { Logging } from "#server/Logging";
import { McpLive } from "#server/McpLive";

const Pages = layerHttp(App, {
  routes: AppRoute,
  budget: "300 millis",
  // The theme script runs before first paint, so a Player who chose light never sees dark flash.
  document: (page) =>
    document({ ...page, head: `<script>${themeInitScript}</script>${page.head}` }),
}).pipe(Layer.provide(InProcessHttpClient));

/**
 * The whole deployable: `/api/*`, `/mcp` and every page. HtmlServerVite serves it in dev and builds it.
 *
 * It answers nothing until every variable in `.env.example` is there, because a server that half
 * works is harder to notice. A host reports only a 500, so the log has to name what is missing.
 */
export default Layer.mergeAll(ApiLive, McpLive, Pages).pipe(
  Layer.tapCause((cause) => Effect.logFatal("the server could not start", cause)),
  Layer.provideMerge(Logging),
);

/** No page is prerendered: each one depends on the day and on the Player. */
export const prerender: ReadonlyArray<string> = [];
