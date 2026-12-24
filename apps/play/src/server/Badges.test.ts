import { describe, expect, it } from "@effect/vitest";
import { wordlexDay } from "@wordlex/domain/day";
import { LANGUAGES, type Track, TRACKS } from "@wordlex/domain/track";
import { BADGES } from "./Badges.ts";

const today = wordlexDay();

/** The Badges that someone earns with one unfinished Game today on each of these Tracks. */
const earnedBy = (tracks: ReadonlyArray<Track>) => {
  const history = tracks.map((track) => ({ ...track, day: today, won: false, guesses: 1 }));
  return BADGES.filter(({ isEarned }) => isEarned(history, today)).map(({ id }) => id);
};

const oneTrackIn = (count: number) =>
  LANGUAGES.slice(0, count).map((language) => ({ language, length: 5 }) as const);

describe("the Badges that count languages and Tracks", () => {
  it("gives Four Languages for any four, and for more than four", () => {
    expect(earnedBy(oneTrackIn(3))).toEqual([]);
    expect(earnedBy(oneTrackIn(4))).toEqual(["all-four-in-a-day"]);
    // Signing in can carry over a whole day at once, so nobody saw this Player at four.
    expect(earnedBy(oneTrackIn(5))).toEqual(["all-four-in-a-day"]);
  });

  it("gives Every Track and Full House only for every Track there is", () => {
    const counted = ["all-four-in-a-day", "all-twelve-tracks", "full-house"];
    expect(earnedBy(TRACKS)).toEqual(counted);
    expect(earnedBy(TRACKS.slice(1))).toEqual(["all-four-in-a-day"]);
  });
});
