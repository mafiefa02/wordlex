import { LANGUAGES, LENGTHS, TRACKS, type Track } from "@wordlex/domain/track";
import type { Locale } from "./copy.ts";
import FIRST_WORDS from "./first-words.json";

/**
 * Every page that opens on the game, one per thing people search for. The routes, the sitemap, the
 * links between translations and the links at the foot of each page all come from this list.
 *
 * Google treats near-copies made for one keyword each as spam, so a page earns its place with an
 * `about` and first words that no other page has.
 */
export interface GamePage {
  path: string;
  locale: Locale;
  /** Pages with the same topic are translations of each other. */
  topic: "home" | "indonesian" | "sundanese" | "javanese" | "afrikaans" | "six" | "seven";
  /** Under 60 characters, or Google cuts it off. */
  title: string;
  /** Under 160 characters, for the same reason. */
  description: string;
  /** What a link to this page says. */
  link: string;
  /** The Track that the page opens on. */
  track: Track;
  /** The Tracks whose first words it shows. */
  tracks: readonly Track[];
  about?: { heading: string; text: readonly string[] };
  questions: readonly { q: string; a: string }[];
}

/** The home page of a Locale. */
export const homePath = (locale: Locale) => (locale === "en" ? "/" : `/${locale}`);

const everyLength = (language: Track["language"]) =>
  LENGTHS.map((length) => ({ language, length }));
const everyLanguage = (length: Track["length"]) =>
  LANGUAGES.map((language) => ({ language, length }));

/** How many words the game accepts in a language, rounded down to a thousand. */
const wordsKnown = (language: Track["language"], locale: Locale) => {
  const count = LENGTHS.reduce((sum, length) => sum + FIRST_WORDS[language][length].accepted, 0);
  return (Math.floor(count / 1000) * 1000).toLocaleString(locale);
};

const CHANGE_EN = {
  q: "When do the words change?",
  a: "At midnight in Jakarta, 00:00 WIB, for everyone at once. That is 17:00 UTC.",
};
const REFUSED_EN = {
  q: "Why was my word not accepted?",
  a: "Our dictionary is probably missing it. You keep your guess, and we note the word for review.",
};
const CHANGE_ID = {
  q: "Kapan kata baru muncul?",
  a: "Setiap tengah malam, pukul 00.00 WIB, serentak untuk semua orang.",
};
const REFUSED_ID = {
  q: "Kenapa kata saya tidak diterima?",
  a: "Mungkin kamus kami belum memuatnya. Kesempatanmu tidak berkurang, dan kata itu kami catat untuk ditinjau.",
};

export const GAME_PAGES: readonly GamePage[] = [
  {
    path: "/",
    locale: "en",
    topic: "home",
    title: `WordleX: Daily Word Game in ${LANGUAGES.length} Languages`,
    description:
      "A free daily word game like Wordle, with 5, 6 and 7 letters, in English, Indonesian, Sundanese, Javanese and Afrikaans. No account needed.",
    link: "English",
    track: { language: "en", length: 5 },
    tracks: everyLength("en"),
    questions: [
      CHANGE_EN,
      {
        q: "How many can I play?",
        a: `Every language and length, once a day. That is ${TRACKS.length} words.`,
      },
      {
        q: "How is it different from Wordle?",
        a: "The idea is the same: guess the word from coloured tiles. WordleX adds words of 6 and 7 letters, and four more languages.",
      },
      REFUSED_EN,
      { q: "Will there be more languages?", a: "Yes, when we find a good dictionary for one." },
    ],
  },
  {
    path: "/6-letters",
    locale: "en",
    topic: "six",
    title: "6-Letter Word Game Like Wordle, Daily | WordleX",
    description:
      "Guess a new 6-letter word every day, in 7 tries. Free to play online in English, Indonesian, Sundanese, Javanese and Afrikaans.",
    link: "6 letters",
    track: { language: "en", length: 6 },
    tracks: everyLanguage(6),
    about: {
      heading: "Six letters, seven guesses",
      text: [
        "A sixth letter gives you more to work with. In English, a good first word tells you more here than it does with 5 letters.",
        "Watch the endings. Many 6-letter English words end in -ED, -ER or -S, so test an E and an R early.",
      ],
    },
    questions: [
      CHANGE_EN,
      {
        q: "How many guesses do I get?",
        a: "Seven, one more than the word has letters.",
      },
      REFUSED_EN,
    ],
  },
  {
    path: "/7-letters",
    locale: "en",
    topic: "seven",
    title: "7-Letter Word Game Like Wordle, Daily | WordleX",
    description:
      "Guess a new 7-letter word every day, in 8 tries. Free to play online in English, Indonesian, Sundanese, Javanese and Afrikaans.",
    link: "7 letters",
    track: { language: "en", length: 7 },
    tracks: everyLanguage(7),
    about: {
      heading: "Seven letters, eight guesses",
      text: [
        "Seven letters look harder than they are. Each guess tests seven of them, so two good words can show you most of the answer.",
        "Think in parts. In Indonesian, a third of these words start with ME-, BER- or PE-. In Sundanese, the most common ending is -NA.",
      ],
    },
    questions: [
      CHANGE_EN,
      {
        q: "How many guesses do I get?",
        a: "Eight, one more than the word has letters.",
      },
      REFUSED_EN,
    ],
  },
  {
    path: "/indonesian",
    locale: "en",
    topic: "indonesian",
    title: "Indonesian Word Game Like Wordle | WordleX",
    description:
      "Guess an Indonesian word every day, with 5, 6 or 7 letters. A free online game for learners and speakers of Bahasa Indonesia.",
    link: "Indonesian",
    track: { language: "id", length: 5 },
    tracks: everyLength("id"),
    about: {
      heading: "A daily game in Indonesian",
      text: [
        "WordleX is a daily word game in Indonesian, like Wordle. There are three new words every day, with 5, 6 and 7 letters. Everyone gets the same ones.",
        "Indonesian is written as it sounds, in plain Latin letters with no accents. That makes it a good language to guess in, even as a beginner.",
        "Start with A. It is in most Indonesian words, sometimes twice. NG and NY are one sound but two letters, so they take two tiles.",
      ],
    },
    questions: [
      CHANGE_EN,
      {
        q: "Does it accept words with prefixes and suffixes?",
        a: `Yes, the common ones, such as MAKANAN and MENARIK. The game knows over ${wordsKnown("id", "en")} Indonesian words.`,
      },
      REFUSED_EN,
    ],
  },
  {
    path: "/sundanese",
    locale: "en",
    topic: "sundanese",
    title: "Sundanese Word Game Like Wordle | WordleX",
    description:
      "Guess a Sundanese word every day, with 5, 6 or 7 letters. A free online game in Basa Sunda, the language of West Java.",
    link: "Sundanese",
    track: { language: "su", length: 5 },
    tracks: everyLength("su"),
    about: {
      heading: "A daily game in Basa Sunda",
      text: [
        "WordleX is a daily word game in Sundanese, like Wordle. There are three new words every day, with 5, 6 and 7 letters. Everyone gets the same ones.",
        "Sundanese is spoken by tens of millions of people, mostly in West Java, and few word games include it.",
        "Look out for EU, a vowel that Indonesian does not have, as in PEUTING, night. It takes two tiles. In 7-letter words, try the ending -NA.",
      ],
    },
    questions: [
      CHANGE_EN,
      {
        q: "Can I type Indonesian words?",
        a: "Yes. The two languages share many words, so an Indonesian word counts as a guess. The answers are Sundanese.",
      },
      REFUSED_EN,
    ],
  },
  {
    path: "/javanese",
    locale: "en",
    topic: "javanese",
    title: "Javanese Word Game Like Wordle | WordleX",
    description:
      "Guess a Javanese word every day, with 5, 6 or 7 letters. A free online game in Basa Jawa, written in Latin letters.",
    link: "Javanese",
    track: { language: "jv", length: 5 },
    tracks: everyLength("jv"),
    about: {
      heading: "A daily game in Basa Jawa",
      text: [
        "WordleX is a daily word game in Javanese, like Wordle. There are three new words every day, with 5, 6 and 7 letters. Everyone gets the same ones.",
        "Javanese has more speakers than any other language of Indonesia’s regions, and few word games include it. Here it is written in Latin letters, not in Aksara Jawa.",
        "DH and TH are one sound but two letters, so they take two tiles. In longer words, try NG- at the start, as in many verbs.",
      ],
    },
    questions: [
      CHANGE_EN,
      {
        q: "Is it Ngoko or Krama?",
        a: "Both. A word of either level can be the answer.",
      },
      REFUSED_EN,
    ],
  },
  {
    path: "/afrikaans",
    locale: "en",
    topic: "afrikaans",
    title: "Afrikaans Word Game Like Wordle | WordleX",
    description:
      "Guess an Afrikaans word every day, with 5, 6 or 7 letters. A free online game for speakers and learners of Afrikaans.",
    link: "Afrikaans",
    track: { language: "af", length: 5 },
    tracks: everyLength("af"),
    about: {
      heading: "A daily game in Afrikaans",
      text: [
        "WordleX is a daily word game in Afrikaans, like Wordle. There are three new words every day, with 5, 6 and 7 letters. Everyone gets the same ones.",
        "Start with E. It is in most Afrikaans words, and double vowels such as EE, OO and AA are common, so do not rule out a letter twice.",
        "Type without accents: SÊ is SE. In 6-letter words, try GE- at the start.",
      ],
    },
    questions: [
      {
        q: "When do the words change?",
        a: "At 19:00 in South Africa, for everyone at once. That is midnight in Jakarta.",
      },
      { q: "Do I need to type ê or ë?", a: "No. Type E, and the word still counts." },
      REFUSED_EN,
    ],
  },
  {
    path: "/id",
    locale: "id",
    topic: "home",
    title: "Game Tebak Kata Bahasa Indonesia Mirip Wordle | WordleX",
    description:
      "Tebak kata bahasa Indonesia setiap hari, 5, 6, atau 7 huruf. Gratis, langsung main online tanpa akun. Ada juga bahasa Sunda dan Jawa.",
    link: "Bahasa Indonesia",
    track: { language: "id", length: 5 },
    tracks: everyLength("id"),
    about: {
      heading: "Game harian bahasa Indonesia",
      text: [
        "WordleX adalah game tebak kata harian dalam bahasa Indonesia, mirip Wordle. Setiap hari ada tiga kata baru: 5 huruf, 6 huruf, dan 7 huruf. Semua orang menebak kata yang sama, jadi hasilnya bisa dibandingkan dengan teman.",
        "Kamu juga bisa main dalam bahasa Sunda dan bahasa Jawa, masing-masing dengan tiga kata baru setiap hari.",
        "Mulai dengan huruf A, karena sebagian besar kata punya huruf itu. NG dan NY dihitung dua huruf, jadi masing-masing memakai dua kotak.",
      ],
    },
    questions: [
      CHANGE_ID,
      {
        q: "Berapa kata yang bisa dimainkan?",
        a: `Semua bahasa dan panjang kata, masing-masing sekali sehari. Totalnya ${TRACKS.length} kata.`,
      },
      {
        q: "Apa bedanya dengan Wordle?",
        a: "Cara mainnya sama. Wordle memakai kata bahasa Inggris 5 huruf. WordleX juga punya kata 6 dan 7 huruf, dalam bahasa Indonesia, Sunda, Jawa, Inggris, dan Afrikaans.",
      },
      {
        q: "Apa kata berimbuhan diterima?",
        a: `Ya, yang umum diterima, misalnya MAKANAN dan MENARIK. Game ini mengenal lebih dari ${wordsKnown("id", "id")} kata bahasa Indonesia.`,
      },
      REFUSED_ID,
    ],
  },
  {
    path: "/id/sunda",
    locale: "id",
    topic: "sundanese",
    title: "Game Tebak Kata Bahasa Sunda Mirip Wordle | WordleX",
    description:
      "Tebak kata bahasa Sunda setiap hari, 5, 6, atau 7 huruf. Game online gratis dalam basa Sunda, langsung main tanpa akun.",
    link: "Bahasa Sunda",
    track: { language: "su", length: 5 },
    tracks: everyLength("su"),
    about: {
      heading: "Game harian dalam basa Sunda",
      text: [
        "WordleX adalah game tebak kata harian dalam bahasa Sunda, mirip Wordle. Setiap hari ada tiga kata baru: 5 huruf, 6 huruf, dan 7 huruf. Semua orang menebak kata yang sama.",
        "Perhatikan EU, seperti pada PEUTING. Bunyinya satu, tetapi memakai dua kotak. Untuk kata 7 huruf, coba akhiran -NA.",
      ],
    },
    questions: [
      CHANGE_ID,
      {
        q: "Boleh menebak dengan kata bahasa Indonesia?",
        a: "Boleh. Banyak kata dipakai di kedua bahasa, jadi tebakanmu tetap diterima. Jawabannya kata bahasa Sunda.",
      },
      REFUSED_ID,
    ],
  },
  {
    path: "/id/jawa",
    locale: "id",
    topic: "javanese",
    title: "Game Tebak Kata Bahasa Jawa Mirip Wordle | WordleX",
    description:
      "Tebak kata bahasa Jawa setiap hari, 5, 6, atau 7 huruf. Game online gratis dalam basa Jawa, langsung main tanpa akun.",
    link: "Bahasa Jawa",
    track: { language: "jv", length: 5 },
    tracks: everyLength("jv"),
    about: {
      heading: "Game harian dalam basa Jawa",
      text: [
        "WordleX adalah game tebak kata harian dalam bahasa Jawa, mirip Wordle, ditulis dengan huruf Latin. Setiap hari ada tiga kata baru: 5 huruf, 6 huruf, dan 7 huruf. Semua orang menebak kata yang sama.",
        "DH dan TH masing-masing memakai dua kotak. Untuk kata yang panjang, coba NG- di awal, seperti pada banyak kata kerja.",
      ],
    },
    questions: [
      CHANGE_ID,
      {
        q: "Ngoko atau krama?",
        a: "Keduanya. Kata dari tingkat mana pun bisa menjadi jawaban.",
      },
      REFUSED_ID,
    ],
  },
  {
    path: "/af",
    locale: "af",
    topic: "home",
    title: "Daaglikse Afrikaanse Woordspeletjie | WordleX",
    description:
      "Raai elke dag ’n Afrikaanse woord met 5, 6 of 7 letters. ’n Gratis aanlyn speletjie soos Wordle, sonder ’n rekening.",
    link: "Afrikaans",
    track: { language: "af", length: 5 },
    tracks: everyLength("af"),
    about: {
      heading: "Elke dag ’n nuwe woord",
      text: [
        "WordleX is ’n daaglikse woordspeletjie in Afrikaans, soos Wordle. Elke dag is daar drie nuwe woorde: met 5, 6 en 7 letters. Almal raai dieselfde woorde.",
        "Begin met E, want dit is in die meeste woorde. Dubbele klinkers soos EE, OO en AA kom baie voor. Vir woorde met 6 letters, probeer GE- aan die begin.",
      ],
    },
    questions: [
      {
        q: "Wanneer verander die woorde?",
        a: "Elke aand om 19:00 Suid-Afrikaanse tyd, vir almal gelyk.",
      },
      { q: "Moet ek ê of ë tik?", a: "Nee. Tik E, en die woord tel steeds." },
      {
        q: "Hoekom is my woord nie aanvaar nie?",
        a: "Dit ontbreek waarskynlik in ons woordeboek. Jy verloor nie ’n raaiskoot nie, en ons hou die woord vir hersiening.",
      },
    ],
  },
];
