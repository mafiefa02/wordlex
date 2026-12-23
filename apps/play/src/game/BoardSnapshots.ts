import { Context, Effect, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { QueryPersistence } from "effect/ui";

const PREFIX = "wordlex:board";

/** The keys of `QueryPersistence`, and those of the app before it, which saved boards by hand. */
const isSnapshot = (key: string) => key.startsWith(`["${PREFIX}",`) || key.startsWith(`${PREFIX}:`);

/**
 * The boards kept in the browser, so that reopening the page shows the last one at once while the
 * API is asked for the real one. `GetBoard` decides what is saved, and which of it still counts.
 */
export class BoardSnapshots extends Context.Reference<{ readonly clear: Effect.Effect<void> }>(
  "play/BoardSnapshots",
  { defaultValue: () => ({ clear: Effect.void }) },
) {
  /** Give it the browser's storage. Without this layer nothing is saved. */
  static readonly layer = Layer.unwrap(
    Effect.gen(function* () {
      const storage = yield* KeyValueStore.KeyValueStore;
      let isOpen = true;

      const clear = Effect.gen(function* () {
        // Saves are written a second late, and leaving the page writes whatever is waiting. A
        // board that arrived just before the sign-out would come back that way.
        isOpen = false;
        const keys = yield* storage.keys;
        // One by one: whatever else is stored on this origin is not ours to clear.
        yield* Effect.forEach(keys.filter(isSnapshot), storage.remove, { discard: true });
      }).pipe(Effect.ignore);

      const guarded = Layer.succeed(KeyValueStore.KeyValueStore, {
        ...storage,
        set: (key, value) => Effect.suspend(() => (isOpen ? storage.set(key, value) : Effect.void)),
      });

      return Layer.merge(
        Layer.succeed(BoardSnapshots, { clear }),
        QueryPersistence.layerKvs({ prefix: PREFIX, maxAge: "1 day" }).pipe(Layer.provide(guarded)),
      );
    }),
  );
}
