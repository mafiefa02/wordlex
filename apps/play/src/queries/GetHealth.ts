import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { Health } from "#api/Api";
import { ApiClient } from "#api/ApiClient";

export class HealthUnavailable extends Schema.TaggedError<HealthUnavailable>()(
  "HealthUnavailable",
  { cause: Schema.Defect() },
) {}

export class GetHealth extends Query.Service<GetHealth>()("play/GetHealth", {
  args: {},
  success: Health,
  error: HealthUnavailable,
  staleTime: "1 minute",
}) {
  static readonly layer = this.toLayer(
    ApiClient.useSync(
      (api) => () =>
        api.health.check().pipe(
          Effect.map(({ data }) => data),
          Effect.mapError((cause) => new HealthUnavailable({ cause })),
        ),
    ),
  );
}
