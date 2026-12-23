import { Effect, Schema } from "effect";
import { Query } from "effect/ui";
import { Board, Track } from "#api/Api";
import { storyCard } from "./storyCard.ts";

/**
 * The share image. It is drawn when the result sheet opens, because Safari refuses to share too
 * long after a press and drawing is the slow half (ADR 0028).
 *
 * A finished board never changes, so its card is drawn once and never again.
 */
export class GetStoryCard extends Query.Service<GetStoryCard>()("play/GetStoryCard", {
  args: { board: Board, track: Track },
  success: Schema.instanceOf(File),
  error: Schema.Literal("Undrawable"),
  staleTime: "Infinity",
  server: false,
}) {
  static readonly layer = this.toLayer(({ board, track }) =>
    storyCard(board, track).pipe(Effect.catchCause(() => Effect.fail("Undrawable" as const))),
  );
}
