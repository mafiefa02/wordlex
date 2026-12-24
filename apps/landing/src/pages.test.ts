import { readFileSync } from "node:fs";
import { TRACKS } from "@wordlex/domain/track";
import { describe, expect, it } from "vite-plus/test";
import { COPY } from "./copy.ts";
import FIRST_WORDS from "./first-words.json";
import { GAME_PAGES, homePath } from "./pages.ts";

describe("GAME_PAGES", () => {
  it.each(GAME_PAGES)("$path fits in a search result", ({ title, description }) => {
    expect(title.length).toBeLessThanOrEqual(60);
    expect(description.length).toBeLessThanOrEqual(160);
  });

  it.each(["path", "title", "description"] as const)("no two pages share a %s", (field) => {
    const values = GAME_PAGES.map((page) => page[field]);
    expect(values).toEqual([...new Set(values)]);
  });

  it("each Locale has one home, where the logo links", () => {
    const homes = GAME_PAGES.filter(({ topic }) => topic === "home");
    expect(homes.map(({ locale }) => locale).toSorted()).toEqual(Object.keys(COPY).toSorted());
    for (const { locale, path } of homes) expect(path).toBe(homePath(locale));
  });

  it("a topic has an English page and at most one page per Locale", () => {
    for (const pages of Map.groupBy(GAME_PAGES, ({ topic }) => topic).values()) {
      const locales = pages.map(({ locale }) => locale);
      expect(locales).toContain("en");
      expect(locales).toEqual([...new Set(locales)]);
    }
  });
});

describe("first-words.json", () => {
  // Only a test may read the word lists. The site must never hold them (ADR 0003).
  const known = new Set(
    readFileSync(new URL("../../../data/words.csv", import.meta.url), "utf8")
      .split("\n")
      .map((row) => row.split(",", 3).join(",")),
  );

  it.each(TRACKS)("$language $length: every word is in the Dictionary", ({ language, length }) => {
    const missing = FIRST_WORDS[language][length].words.filter(
      (word) => !known.has(`${language},${length},${word}`),
    );
    expect(missing).toEqual([]);
  });
});
