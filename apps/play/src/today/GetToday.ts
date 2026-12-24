import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { Today } from "#api/Api";
import { ApiClient } from "#api/ApiClient";

/**
 * How the Player stands on every Track today. `KeepBoard` writes each Guess into it, so it is right
 * before the API is asked again. It may still hold an earlier WordleX Day, so compare its `day`.
 */
export class GetToday extends Query.Service<GetToday>()("play/GetToday", {
  success: Today,
  error: Schema.Literal("Unreadable"),
  // Asked again whenever the page is shown, because the Player may have played somewhere else.
  staleTime: 0,
  // A server render carries no cookie, so it would answer for an anonymous Player with no Game.
  server: false,
}) {
  static readonly layer = this.toLayer(
    ApiClient.useSync(
      (api) => () =>
        api.daily.today().pipe(
          Effect.map(({ data }) => data),
          Effect.mapError(() => "Unreadable" as const),
        ),
    ),
  );
}
