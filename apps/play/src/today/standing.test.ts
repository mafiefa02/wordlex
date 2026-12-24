import { describe, expect, it } from "@effect/vitest";
import { today } from "#testing/today";
import { nextTrack } from "./standing.ts";

const won = { status: "won", guesses: 3 } as const;
const SU6 = { language: "su", length: 6 } as const;

describe("nextTrack", () => {
  it("stays in the language, from its shortest open length", () => {
    expect(nextTrack(today(), SU6)).toEqual({ language: "su", length: 5 });
    expect(
      nextTrack(
        today(({ length }) => (length === 5 ? won : {})),
        SU6,
      ),
    ).toEqual({
      language: "su",
      length: 7,
    });
  });

  it("goes to the other languages in order, and counts a Game in progress as open", () => {
    const state = today(({ language, length }) => {
      if (language === "su" || length === 5) return won;
      return language === "en" ? { guesses: 2 } : {};
    });
    expect(nextTrack(state, SU6)).toEqual({ language: "en", length: 6 });
  });

  it("passes over a Track with no words", () => {
    const state = today(({ language }) => (language === "su" ? { available: false } : {}));
    expect(nextTrack(state, SU6)).toEqual({ language: "en", length: 5 });
  });

  it("offers nothing when every other Track is finished, or nobody knows", () => {
    const state = today(({ language, length }) =>
      language === "su" && length === 6 ? {} : { status: "lost", guesses: length + 1 },
    );
    expect(nextTrack(state, SU6)).toBeUndefined();
    expect(nextTrack(undefined, SU6)).toBeUndefined();
  });
});
