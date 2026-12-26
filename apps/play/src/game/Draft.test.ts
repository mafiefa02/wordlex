import { assert, describe, test } from "@effect/vitest";
import {
  deleteLetter,
  emptyDraft,
  moveRing,
  ringFirstGap,
  ringOf,
  ringTile,
  skipTile,
  typeLetter,
  wordOf,
} from "./Draft.ts";

/** One character a key: `_` is Space, `<` is Delete, `←` and `→` move, `!` is Enter, 1 to 5 press a Tile. */
const press = (keys: string) =>
  [...keys].reduce((draft, key) => {
    if (key === "_") return skipTile(draft);
    if (key === "<") return deleteLetter(draft);
    if (key === "←") return moveRing(draft, -1);
    if (key === "→") return moveRing(draft, 1);
    if (key === "!") return ringFirstGap(draft);
    return /\d/.test(key) ? ringTile(draft, Number(key) - 1) : typeLetter(draft, key);
  }, emptyDraft(5));

const show = (keys: string) => {
  const draft = press(keys);
  const ring = ringOf(draft);
  return draft.letters
    .map((letter, column) => (column === ring ? `[${letter || "_"}]` : letter || "_"))
    .join("");
};

describe("Draft", () => {
  test.each([
    ["", "[_]____"],
    ["CRE", "CRE[_]_"],
    ["CREAKS", "CREAK"],
    ["CREAK<", "CREA[_]"],
    ["CREAK<<", "CRE[_]_"],
    ["C<<", "[_]____"],
    ["S_EN", "S_EN[_]"],
    ["S_EN_", "S[_]EN_"],
    ["S_ENT", "S[_]ENT"],
    ["CREA_", "CREA[_]"],
    ["CREAK_", "CREAK"],
    ["CREAK←_", "CRE[A]K"],
    ["S_ENTC", "SCENT"],
    ["S_ENTCX", "SCENT"],
    ["CREAK2L", "CLEAK"],
    ["CRE1B", "BRE[_]_"],
    ["S_ENTC<", "S[_]ENT"],
    ["S_E<<", "S[_]___"],
    ["S_E<<<", "[_]____"],
    ["CREAK2<", "C[_]EAK"],
    ["←", "[_]____"],
    ["CREAK→", "CREA[K]"],
    ["CREAK←", "CRE[A]K"],
    ["S_ENTC→", "SC[E]NT"],
    ["S_EN!", "S[_]EN_"],
  ])("%s gives %s", (keys, row) => {
    assert.strictEqual(show(keys), row);
  });

  test("is a word only when no Tile is empty", () => {
    assert.isNull(wordOf(press("S_ENT")));
    assert.strictEqual(wordOf(press("S_ENTC")), "SCENT");
  });
});
