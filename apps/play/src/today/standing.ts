import { type Track, TRACKS } from "@wordlex/domain/track";
import { UiSchema } from "effect/ui";
import { Schema } from "effect";
import type { Board, Today } from "#api/Api";

/** Where the Player stands on one Track today. */
export const Standing = UiSchema.TaggedEnum({
  /** Nobody has said yet, or the API could not be asked. */
  Unknown: {},
  NotPlayed: {},
  Playing: { guesses: Schema.Int },
  Won: { guesses: Schema.Int },
  Lost: {},
});
export type Standing = typeof Standing.Type;

const isTrack =
  ({ language, length }: Track) =>
  (other: Track) =>
    other.language === language && other.length === length;

export const standingOn = (today: Today | undefined, track: Track): Standing => {
  const found = today?.tracks.find(isTrack(track));
  if (found === undefined) return Standing.Unknown();
  if (found.status === "won") return Standing.Won({ guesses: found.guesses });
  if (found.status === "lost") return Standing.Lost();
  return found.guesses === 0 ? Standing.NotPlayed() : Standing.Playing({ guesses: found.guesses });
};

const isFinished = ({ status }: Pick<Board, "status">) => status === "won" || status === "lost";

export const finishedCount = (today: Today) => today.tracks.filter(isFinished).length;

/** What a board that just came back says about its Track. */
export const withBoard = (today: Today, track: Track, { guesses, status }: Board): Today => ({
  ...today,
  tracks: today.tracks.map((it) =>
    isTrack(track)(it) ? { ...it, status, guesses: guesses.length } : it,
  ),
});

/** `today` before anyone may know that the Game on `track` has ended. */
export const withoutEnding = (today: Today, track: Track): Today => ({
  ...today,
  tracks: today.tracks.map((it) => (isTrack(track)(it) ? { ...it, status: "playing" } : it)),
});

/**
 * The Track to offer after a Game on `current`: another length of the same language first, then the
 * other languages in their order. There is none once every Track is finished, or while nobody knows.
 */
export const nextTrack = (today: Today | undefined, current: Track): Track | undefined => {
  const isOpen = (track: Track) =>
    !isTrack(current)(track) &&
    today?.tracks.some((it) => isTrack(track)(it) && it.available && !isFinished(it));
  const open = TRACKS.filter(isOpen);
  return open.find(({ language }) => language === current.language) ?? open[0];
};
