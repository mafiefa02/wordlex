import { wordlexDay } from "@wordlex/domain/day";
import type { Track } from "@wordlex/domain/track";
import { Context, Effect, Layer, Predicate } from "effect";
import { SecureRandom } from "effect/crypto";
import type { Board, GameOver, Submitted } from "#api/Api";
import { ApiClient } from "#api/ApiClient";
import { Trouble, toTrouble } from "./Trouble.ts";

export type Guess = Track & {
  readonly word: string;
  /** The WordleX Day of the board on screen, which may be over by now. */
  readonly day: Board["day"];
};

const requireToday = (day: Guess["day"]) =>
  Effect.suspend(() =>
    day === wordlexDay() ? Effect.void : Effect.fail(new Trouble({ reason: "BoardExpired" })),
  );

/**
 * Sends Guesses, and holds the `Idempotency-Key`s that make sending one twice safe (ADR 0024).
 *
 * The keys stay in here. The one that starts a Game is a credential, and a Model is written to
 * the message log and the page.
 */
export class Guesses extends Context.Service<
  Guesses,
  {
    readonly send: (
      guess: Guess,
    ) => Effect.Effect<typeof Submitted.Type, typeof GameOver.Type | Trouble>;
  }
>()("play/Guesses") {
  static readonly layer = Layer.effect(
    Guesses,
    Effect.gen(function* () {
      const api = yield* ApiClient;

      // One key per intent, not one per press. Starting is one intent for a whole Daily: two
      // presses of Enter are the same Game. Sending is one intent per word.
      const starts = new Map<string, string>();
      const guesses = new Map<string, { readonly word: string; readonly key: string }>();

      const send = Effect.fn("Guesses.send")(function* ({ day, language, length, word }: Guess) {
        const daily = `${day}:${language}:${length}`;
        const track = { language, length };

        const held = guesses.get(daily);
        const sent = held?.word === word ? held : { word, key: SecureRandom.uuidV4Unsafe() };
        guesses.set(daily, sent);
        const guess = api.game.guess({
          headers: { "idempotency-key": sent.key },
          payload: { ...track, word },
        });

        // A Guess never starts a Game (ADR 0022), so the first one on a Track is refused. The
        // Player did ask to play, by pressing Enter on a full row, so the Game is started for them
        // and the same Guess goes out again. Only today's board may do that: the word on an older
        // one was meant for another Daily.
        const startToday = Effect.gen(function* () {
          yield* requireToday(day);
          const key = starts.get(daily) ?? SecureRandom.uuidV4Unsafe();
          starts.set(daily, key);
          yield* api.game.start({ headers: { "idempotency-key": key }, payload: track });
        });

        const { data } = yield* guess.pipe(
          Effect.catchTag("NO_GAME_TOKEN", () => Effect.andThen(startToday, guess)),
          Effect.catchIf(
            (error) =>
              !Predicate.isTagged(error, "GAME_OVER") && !Predicate.isTagged(error, "Trouble"),
            (error) => Effect.flatMap(toTrouble(error), Effect.fail),
          ),
        );
        // Dropped only now. Without a board in the answer the Guess may still have landed, and the
        // same word under a new key would spend a second row.
        guesses.delete(daily);
        return data;
      });

      return Guesses.of({ send });
    }),
  );
}
