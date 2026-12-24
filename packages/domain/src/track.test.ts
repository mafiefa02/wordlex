import { describe, expect, it } from "vite-plus/test";
import { LANGUAGES, SHORT_NAMES } from "./track.ts";

describe("SHORT_NAMES", () => {
  it.each(LANGUAGES)("%s fits one row of Tiles on a phone", (language) => {
    expect(SHORT_NAMES[language]).toMatch(/^\p{L}{1,10}$/u);
  });
});
