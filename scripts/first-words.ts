// Finds the best first Guesses for every Track and writes them for the landing page. Run it again
// after `data/words.csv` changes:
//
//   node scripts/first-words.ts
//
// A first Guess is good when the Answers that would give the same Marks are few. So each word is
// scored against the whole Answer Pool, and the words that leave the fewest Answers on average win.
import { readFileSync, writeFileSync } from "node:fs";
import { LANGUAGES, LENGTHS } from "../packages/domain/src/track.ts";

const OUT = new URL("../apps/landing/src/first-words.json", import.meta.url);

/**
 * The Marks of `score` in `@wordlex/domain`, packed into one number. That one builds an array for
 * each pair of words, which takes over a minute for the 12 million pairs here.
 */
function marksKey(guess: string, answer: string): number {
  const unspoken = new Uint8Array(128);
  for (let i = 0; i < answer.length; i++) {
    if (guess[i] !== answer[i]) unspoken[answer.charCodeAt(i)]! += 1;
  }
  let key = 0;
  for (let i = 0; i < guess.length; i++) {
    const letter = guess.charCodeAt(i);
    key *= 3;
    if (guess[i] === answer[i]) key += 2;
    else if (unspoken[letter]! > 0) {
      unspoken[letter]! -= 1;
      key += 1;
    }
  }
  return key;
}

const rows = readFileSync(new URL("../data/words.csv", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .slice(1)
  .map((row) => row.split(","));

function study(language: string, length: number) {
  const track = rows.filter(([lang, size]) => lang === language && Number(size) === length);
  const answers = track
    .filter(([, , , , inAnswerPool]) => inAnswerPool === "true")
    .map(([, , word = ""]) => word);

  const ranked = answers
    .map((word) => {
      const groups = new Map<number, number>();
      for (const answer of answers) {
        const marks = marksKey(word, answer);
        groups.set(marks, (groups.get(marks) ?? 0) + 1);
      }
      const left = [...groups.values()].reduce((sum, size) => sum + size * size, 0);
      return { word, left: left / answers.length };
    })
    .toSorted((a, b) => a.left - b.left)
    .slice(0, 3);

  const letters = new Map<string, number>();
  for (const answer of answers) {
    for (const letter of new Set(answer)) letters.set(letter, (letters.get(letter) ?? 0) + 1);
  }

  return {
    words: ranked.map(({ word }) => word),
    letters: [...letters]
      .toSorted(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([letter]) => letter),
    accepted: track.length,
  };
}

const studied = LANGUAGES.map((language) => [
  language,
  Object.fromEntries(LENGTHS.map((length) => [length, study(language, length)])),
]);
writeFileSync(OUT, `${JSON.stringify(Object.fromEntries(studied), null, 2)}\n`);
