import { Context, Layer } from "effect";
import { HttpApiClient } from "effect/http-api";
import { Api } from "./Api.ts";

export class ApiClient extends Context.Service<ApiClient, HttpApiClient.ForApi<typeof Api>>()(
  "play/ApiClient",
) {
  static readonly layer = Layer.effect(ApiClient, HttpApiClient.make(Api));
}
