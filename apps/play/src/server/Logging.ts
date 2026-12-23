import { Config, Effect, Layer, Logger, References } from "effect";

const Level = Layer.effect(
  References.MinimumLogLevel,
  Config.LogLevel("LOG_LEVEL").pipe(Config.withDefault("Info"), Effect.orDie),
);

/** One JSON object per line in production, because the host cuts a longer message at each line. */
const Format = Layer.unwrap(
  Config.String("NODE_ENV").pipe(
    Config.withDefault("development"),
    Effect.orDie,
    Effect.map((env) => (env === "production" ? Logger.layer([Logger.consoleJson]) : Layer.empty)),
  ),
);

/** Reads `LOG_LEVEL`. It applies to the pages and the API. */
export const Logging = Layer.merge(Level, Format);
