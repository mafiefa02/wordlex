import { readFileSync } from "node:fs";
import { TRACKS } from "@wordlex/domain/track";
import { describe, expect, it } from "vite-plus/test";
import { EXAMPLES } from "./examples.ts";

// Only this test may read the word lists. The site must never hold them (ADR 0003).
const rows = readFileSync(new URL("../../../data/words.csv", import.meta.url), "utf8")
  .split("\n")
  .map((row) => row.split(","));
const inAnswerPool = new Map(
  rows.map(([language, length, word, , answer]) => [`${language},${length},${word}`, answer]),
);

describe("EXAMPLES", () => {
  it.each(TRACKS)("$language $length: real words, and the last is never an Answer", (track) => {
    const { language, length } = track;
    const [first, second, solved] = EXAMPLES[language][length].map((word) =>
      inAnswerPool.get(`${language},${length},${word.toLowerCase()}`),
    );
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(solved).toBe("false");
  });
});
