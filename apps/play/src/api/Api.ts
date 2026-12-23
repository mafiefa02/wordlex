import { Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

export const Health = Schema.Struct({
  ok: Schema.Literal(true),
  day: Schema.String,
});

const HealthGroup = HttpApiGroup.make("health").add(
  HttpApiEndpoint.get("check", "/api/health", {
    // Every endpoint answers in the `{ data }` envelope (ADR 0023).
    success: Schema.Struct({ data: Health }),
  }),
);

/** The contract alone. The browser imports this file, so it holds no handlers. */
export class Api extends HttpApi.make("play").add(HealthGroup) {}
