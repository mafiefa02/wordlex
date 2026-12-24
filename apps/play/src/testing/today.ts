import { wordlexDay } from "@wordlex/domain/day";
import { type Track, TRACKS } from "@wordlex/domain/track";
import type { Today } from "#api/Api";

type Standing = Partial<Today["tracks"][number]>;

/** Every Track unplayed today, except for what `change` says of each. */
export const today = (change: (track: Track) => Standing = () => ({})): Today => ({
  day: wordlexDay(),
  tracks: TRACKS.map((track) => {
    const { available = true, guesses = 0, status = "playing" } = change(track);
    return { language: track.language, length: track.length, available, guesses, status };
  }),
});
