import { Context, Effect, Layer } from "effect";
import { HttpClient, HttpClientError, HttpClientRequest, HttpClientResponse } from "effect/http";

type Answer = { readonly status: number; readonly body: unknown } | "lost";

export const failed = (status: number, code: string): Answer => ({
  status,
  body: { error: { code, message: "for a log" } },
});
export const answered = (data: unknown): Answer => ({ status: 200, body: { data } });

type Asked = { readonly path: string; readonly key: string | undefined };

/** An API that gives the answers a test wrote, in order, and keeps what it was asked. */
export class ScriptedApi extends Context.Service<
  ScriptedApi,
  {
    readonly asked: ReadonlyArray<Asked>;
    readonly willAnswer: (...answers: ReadonlyArray<Answer | Effect.Effect<Answer>>) => void;
    /** For a page that asks several things at once. It goes before `willAnswer`, and stays. */
    readonly alwaysAnswers: (path: string, answer: Answer) => void;
  }
>()("play/testing/ScriptedApi") {
  static readonly layer = Layer.effectContext(
    Effect.sync(() => {
      const asked: Array<Asked> = [];
      const answers: Array<Answer | Effect.Effect<Answer>> = [];
      const standing = new Map<string, Answer>();

      const answer = Effect.fnUntraced(function* (request: HttpClientRequest.HttpClientRequest) {
        const { headers, url } = request;
        const path = new URL(url).pathname;
        asked.push({ path, key: headers["idempotency-key"] });
        const next = standing.get(path) ?? answers.shift();
        if (next === undefined) return yield* Effect.die(`the script has no answer for ${url}`);
        const given = Effect.isEffect(next) ? yield* next : next;
        if (given === "lost") {
          return yield* new HttpClientError.HttpClientError({
            reason: new HttpClientError.TransportError({ request }),
          });
        }
        return HttpClientResponse.fromWeb(
          request,
          Response.json(given.body, { status: given.status }),
        );
      });

      return Context.make(ScriptedApi, {
        asked,
        willAnswer: (...next) => void answers.push(...next),
        alwaysAnswers: (path, next) => void standing.set(path, next),
      }).pipe(
        Context.add(
          HttpClient.HttpClient,
          HttpClient.make(answer).pipe(
            HttpClient.mapRequest(HttpClientRequest.prependUrl("http://localhost")),
          ),
        ),
      );
    }),
  );
}
