export const LANGUAGES = ["en", "id", "su", "jv", "af"] as const;
export type Language = (typeof LANGUAGES)[number];

export const LENGTHS = [5, 6, 7] as const;
export type Length = (typeof LENGTHS)[number];

/** A language paired with a word length. */
export type Track = {
  language: Language;
  length: Length;
};

export const TRACKS: readonly Track[] = LANGUAGES.flatMap((language) =>
  LENGTHS.map((length) => ({ language, length })),
);

export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  id: "Bahasa Indonesia",
  su: "Basa Sunda",
  jv: "Basa Jawa",
  af: "Afrikaans",
};

/**
 * Both apps show these one letter per Tile, in a single row. Ten letters is the most that fits a
 * 320px phone.
 */
export const SHORT_NAMES: Record<Language, string> = {
  en: "English",
  id: "Indonesia",
  su: "Sunda",
  jv: "Jawa",
  af: "Afrikaans",
};

/** A Track as a Player reads it: `Basa Sunda, 7 letters`. */
export const trackLabel = ({ language, length }: Track) =>
  `${LANGUAGE_NAMES[language]}, ${length} letters`;

/** How many Guesses a Game grants. One more than the word is long. */
export function guessBudget(length: Length): number {
  return length + 1;
}
