import { dayEndsAt } from "@wordlex/domain/day";
import { DateTime, Effect } from "effect";

/** Waits until a WordleX Day is over. One timer, not a clock that ticks. */
export const untilEndOf = Effect.fnUntraced(function* (day: string) {
  const now = yield* DateTime.now;
  yield* Effect.sleep(Math.max(0, dayEndsAt(day).getTime() - DateTime.toEpochMillis(now)));
});
