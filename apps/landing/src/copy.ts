import { LANGUAGE_NAMES, type Language, LANGUAGES, SHORT_NAMES } from "@wordlex/domain/track";

/** The languages this site is written in. The game has more: `LANGUAGES` in `@wordlex/domain`. */
export type Locale = "en" | "id" | "af";

/** The words every page of one Locale shares. */
export interface Copy {
  /** As the Locale writes its own name, for the links between translations. */
  name: string;
  ogLocale: string;
  skipToContent: string;
  /** "Guess a [5]-letter word in [ENGLISH]". `unit` touches the number. */
  headline: { before: string; unit: string; after: string };
  /** What a screen reader and a search engine read in the headline, in place of the Tiles. */
  headlineNames: Record<Language, string>;
  tagline: string;
  play: string;
  language: string;
  wordLength: string;
  letters: string;
  /** Read aloud, and shown without JavaScript. */
  newWordsAt: string;
  /** Before the countdown. */
  newWordsIn: string;
  howToPlay: string;
  marks: { exact: string; present: string; absent: string };
  guessBudget: string;
  firstWords: string;
  firstWordsNote: string;
  commonLetters: string;
  questions: string;
  more: string;
  privacy: string;
  terms: string;
  notAffiliated: string;
}

export const COPY: Record<Locale, Copy> = {
  en: {
    name: "English",
    ogLocale: "en_US",
    skipToContent: "Skip to content",
    headline: { before: "Guess a", unit: "-letter", after: "word in" },
    headlineNames: LANGUAGE_NAMES,
    tagline: `A new word every day in ${LANGUAGES.length} languages. Free, no account needed.`,
    play: "Play",
    language: "Language",
    wordLength: "Word length",
    letters: "letters",
    newWordsAt: "New words at 00:00 WIB",
    newWordsIn: "New words in",
    howToPlay: "How to play",
    marks: {
      exact: "Right letter, right place",
      present: "Right letter, wrong place",
      absent: "Not in the word",
    },
    guessBudget: "You get one more guess than the word has letters.",
    firstWords: "Best first words",
    firstWordsNote:
      "We tried every possible answer as a first guess. These leave the fewest words to choose from.",
    commonLetters: "Common letters",
    questions: "Questions",
    more: "More words to guess",
    privacy: "Privacy",
    terms: "Terms",
    notAffiliated:
      "WordleX is an independent game. It is not affiliated with Wordle or The New York Times.",
  },
  id: {
    name: "Bahasa Indonesia",
    ogLocale: "id_ID",
    skipToContent: "Langsung ke isi",
    headline: { before: "Tebak kata", unit: " huruf", after: "bahasa" },
    // "Bahasa" is already in the sentence.
    headlineNames: { ...SHORT_NAMES, en: "Inggris" },
    tagline: `Kata baru setiap hari dalam ${LANGUAGES.length} bahasa. Gratis, tanpa akun.`,
    play: "Main",
    language: "Bahasa",
    wordLength: "Panjang kata",
    letters: "huruf",
    newWordsAt: "Kata baru pukul 00.00 WIB",
    newWordsIn: "Kata baru dalam",
    howToPlay: "Cara main",
    marks: {
      exact: "Huruf benar, posisi benar",
      present: "Huruf benar, posisi salah",
      absent: "Tidak ada di kata itu",
    },
    guessBudget: "Kesempatan menebak selalu satu lebih banyak dari jumlah hurufnya.",
    firstWords: "Kata pertama terbaik",
    firstWordsNote:
      "Kami mencoba semua kemungkinan jawaban sebagai tebakan pertama. Kata-kata ini menyisakan pilihan paling sedikit.",
    commonLetters: "Huruf tersering",
    questions: "Pertanyaan",
    more: "Tebak kata lainnya",
    privacy: "Privasi",
    terms: "Ketentuan",
    notAffiliated:
      "WordleX adalah game independen, tidak terafiliasi dengan Wordle atau The New York Times.",
  },
  af: {
    name: "Afrikaans",
    ogLocale: "af_ZA",
    skipToContent: "Gaan na inhoud",
    headline: { before: "Raai ’n", unit: "-letterwoord", after: "in" },
    headlineNames: LANGUAGE_NAMES,
    tagline: `Elke dag ’n nuwe woord in ${LANGUAGES.length} tale. Gratis, sonder ’n rekening.`,
    play: "Speel",
    language: "Taal",
    wordLength: "Woordlengte",
    letters: "letters",
    newWordsAt: "Nuwe woorde om 19:00 SAST",
    newWordsIn: "Nuwe woorde oor",
    howToPlay: "Hoe om te speel",
    marks: {
      exact: "Regte letter, regte plek",
      present: "Regte letter, verkeerde plek",
      absent: "Nie in die woord nie",
    },
    guessBudget: "Jy kry een raaiskoot meer as wat die woord letters het.",
    firstWords: "Beste eerste woorde",
    firstWordsNote:
      "Ons het elke moontlike antwoord as eerste raaiskoot probeer. Hierdie woorde laat die minste keuses oor.",
    commonLetters: "Algemene letters",
    questions: "Vrae",
    more: "Raai nog woorde",
    privacy: "Privaatheid",
    terms: "Voorwaardes",
    notAffiliated:
      "WordleX is ’n onafhanklike speletjie en is nie aan Wordle of The New York Times verbonde nie.",
  },
};
