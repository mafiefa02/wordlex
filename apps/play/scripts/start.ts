// Serves the built app on this machine, the way the host does: a file from `dist/client` when one
// matches, and the emitted handler for everything else. Vercel runs `api/index.js` instead.
import * as NodeHttp from "node:http";
import * as NodeURL from "node:url";
import { NodeHttpServer, NodeRuntime } from "@effect/platform-node";
import { Config, Effect, Layer } from "effect";
import { HttpEffect, HttpServer, HttpStaticServer } from "effect/http";

const dist = new URL("../dist/", import.meta.url);

const App = Layer.unwrap(
  Effect.gen(function* () {
    const files = yield* HttpStaticServer.make({
      root: NodeURL.fileURLToPath(new URL("client", dist)),
    });
    // Imported by URL, because the file exists only after a build.
    const server: { handler: (request: Request) => Promise<Response> } = yield* Effect.promise(
      () => import(new URL("server/index.js", dist).href),
    );
    return HttpServer.serve(Effect.catch(files, () => HttpEffect.fromWebHandler(server.handler)));
  }),
);

const NodeServer = Layer.unwrap(
  Effect.map(Config.Port("PORT").pipe(Config.withDefault(3001)), (port) =>
    NodeHttpServer.layer(NodeHttp.createServer, { port }),
  ),
);

App.pipe(HttpServer.withLogAddress, Layer.provide(NodeServer), Layer.launch, NodeRuntime.runMain);
