import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { Profile } from "#api/Api";
import { ApiClient } from "#api/ApiClient";

/**
 * Who is signed in, or null.
 *
 * A failed request answers null as well. If the API cannot be reached nobody knows who this is,
 * and offering to sign in is the safe way to be wrong.
 */
export class GetAccount extends Query.Service<GetAccount>()("play/GetAccount", {
  success: Schema.NullOr(Profile.fields.account),
  // Signing in and out both load the page again, so one answer lasts a visit.
  staleTime: "Infinity",
  // A server render carries no cookie, so it cannot know.
  server: false,
}) {
  static readonly layer = this.toLayer(
    ApiClient.useSync(
      (api) => () =>
        api.me.profile().pipe(
          Effect.map(({ data }) => data.account),
          Effect.orElseSucceed(() => null),
        ),
    ),
  );
}
