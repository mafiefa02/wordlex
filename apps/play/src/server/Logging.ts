import { Config, Effect, Layer, References } from "effect";

/** Reads `LOG_LEVEL`. The log level applies to the pages and the API. */
export const Logging = Layer.effect(
  References.MinimumLogLevel,
  Config.LogLevel("LOG_LEVEL").pipe(Config.withDefault("Info"), Effect.orDie),
);
