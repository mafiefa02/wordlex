import type { Mark } from "@wordlex/domain/mark";
import { describe, expect, it } from "@effect/vitest";
import type { Board } from "#api/Api";
import { shareText } from "./share.ts";

const marks: Record<string, ReadonlyArray<Mark>> = {
  quick: ["absent", "absent", "absent", "present", "absent"],
  zebra: ["exact", "exact", "exact", "exact", "exact"],
};
const guess = (word: string) => ({ word, marks: marks[word] ?? [] });

const EN5 = { language: "en", length: 5 } as const;
const won: Board = {
  day: "2026-12-04",
  status: "won",
  guesses: [guess("quick"), guess("zebra")],
  answer: "zebra",
};

describe("shareText", () => {
  it("says the Track, the WordleX Day, the count and the Marks", () => {
    expect(shareText(won, EN5)).toBe(
      [
        "WORDLEX · English, 5 letters",
        "4 Dec 2026 · 2/6",
        "",
        "⬛⬛⬛🟨⬛",
        "🟩🟩🟩🟩🟩",
        "",
        "play.wordlex.afiefabd.com",
      ].join("\n"),
    );
  });

  it("links to the Track that was played", () => {
    expect(shareText(won, { language: "su", length: 7 })).toMatch(
      /\nplay\.wordlex\.afiefabd\.com\/\?lang=su&length=7$/,
    );
  });

  it("never holds a Guess or the Answer, won or lost", () => {
    for (const status of ["won", "lost"] as const) {
      const text = shareText({ ...won, status }, EN5).toLowerCase();
      for (const word of ["quick", "zebra"]) expect(text).not.toContain(word);
    }
    expect(shareText({ ...won, status: "lost" }, EN5)).toContain("X/6");
  });
});
