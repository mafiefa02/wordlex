/**
 * Strips accents and lowercases. The Dictionary's keys were made with this and a Guess is looked
 * up with it, so a second copy that disagreed would turn real words into Unknown Words.
 */
export const fold = (word: string) =>
  word
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
