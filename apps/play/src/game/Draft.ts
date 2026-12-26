import { Schema } from "effect";

/** The row that has not been sent. A Player may leave a Tile empty and come back to it. */
export const Draft = Schema.Struct({
  letters: Schema.Array(Schema.String),
  at: Schema.Int,
  /** The last key was a letter. `ringOf` puts the ring away when that letter filled the row. */
  typedLast: Schema.Boolean,
});
type Draft = typeof Draft.Type;

export const emptyDraft = (length: number): Draft => ({
  letters: Array.from({ length }, () => ""),
  at: 0,
  typedLast: false,
});

const ringed = (draft: Draft, at: number): Draft => ({ ...draft, at, typedLast: false });

const withLetter = ({ letters }: Draft, at: number, letter: string) =>
  letters.map((held, column) => (column === at ? letter : held));

/** The first empty Tile after `at`, going round the end of the row and back to `at` itself. */
const nextGap = (letters: Draft["letters"], at: number) => {
  const after = letters.indexOf("", at + 1);
  const gap = after === -1 ? letters.indexOf("") : after;
  return gap === -1 ? undefined : gap;
};

export const ringOf = ({ at, letters, typedLast }: Draft) =>
  typedLast && !letters.includes("") ? null : at;

export const wordOf = ({ letters }: Draft) => (letters.includes("") ? null : letters.join(""));

export const hasNoLetters = ({ letters }: Draft) => letters.every((letter) => letter === "");

export const typeLetter = (draft: Draft, letter: string): Draft => {
  const ring = ringOf(draft);
  if (ring === null) return draft;
  const letters = withLetter(draft, ring, letter);
  return { letters, at: nextGap(letters, ring) ?? ring, typedLast: true };
};

export const deleteLetter = (draft: Draft): Draft => {
  const at = draft.letters[draft.at] === "" ? Math.max(0, draft.at - 1) : draft.at;
  return { letters: withLetter(draft, at, ""), at, typedLast: false };
};

export const skipTile = (draft: Draft): Draft => {
  const gap = nextGap(draft.letters, draft.at);
  return gap === undefined ? draft : ringed(draft, gap);
};

export const moveRing = (draft: Draft, by: -1 | 1): Draft =>
  ringed(draft, Math.min(draft.letters.length - 1, Math.max(0, draft.at + by)));

export const ringTile = (draft: Draft, column: number): Draft => ringed(draft, column);

export const ringFirstGap = (draft: Draft): Draft => {
  const gap = draft.letters.indexOf("");
  return gap === -1 ? draft : ringed(draft, gap);
};
