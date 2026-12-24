#!/usr/bin/env node
// Builds the one committed CSV that seeds the `word` table (ADR 0018).
//
// Derives a Dictionary and an Answer Pool per Track and applies mechanical filters
// (ADR 0004). Self-contained: fetches its own sources, about 100 MB, and caches them
// under data/.cache/. `data/README.md` says who made them and under which licence.
//
// Requires macOS for /usr/share/dict/web2, the cased dictionary the English
// proper-noun filter needs — see ADR 0004. Refuses to run without it, because
// silently shipping English pools full of `aaron` and `alaska` is worse than
// not shipping. It also calls `bunzip2`, which macOS has.
//
// Running this is a deliberate act, perhaps twice a year. The diff is the point —
// so the run says which sources came off disk and how old they are. A cache that
// silently answers for the network turns "upstream has not changed" and "I did
// not ask upstream" into the same empty diff. Pass --refresh to refetch.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { fold } from "../packages/domain/src/fold.ts";

// Resolved against this file, so the script behaves the same run from anywhere.
const REPO = new URL("../", import.meta.url);
const CACHE = fileURLToPath(new URL("data/.cache", REPO));
const OUT = fileURLToPath(new URL("data/words.csv", REPO));

// Pinned to commits. Saka-NLP 0.4.0 replaced its dictionaries with much smaller ones, and an
// unpinned URL would have dropped about 8,500 of our words on the next run.
const SAKA = "https://raw.githubusercontent.com/Muhammad-Ikhwan-Fathulloh/Saka-NLP";
const SAKA_0_2_8 = `${SAKA}/eb0b05bcd99f37eb9e35031be08a2f01a3f89e38/saka/dict`;
const SAKA_0_4_0 = `${SAKA}/40a40ff41efa51727edf61f83e1245b7aeb93949/saka/dict`;
const GOOGLE =
  "https://raw.githubusercontent.com/google/language-resources/a90601024f07ab7e96c911243324e0adeb16da96";
const LIBREOFFICE =
  "https://raw.githubusercontent.com/LibreOffice/dictionaries/892f0f402cf8347aa3273f774365c094c310cf1b";

const SOURCES = {
  "su_old.json": `${SAKA_0_2_8}/sunda_dict.json`,
  "jv_old.json": `${SAKA_0_2_8}/jawa_dict.json`,
  "su_core.json": `${SAKA_0_4_0}/sunda_dict.json`,
  "jv_core.json": `${SAKA_0_4_0}/jawa_dict.json`,
  "su_google.tsv": `${GOOGLE}/su/data/lexicon.tsv`,
  "jv_google.tsv": `${GOOGLE}/jv/data/lexicon.tsv`,
  "af_nchlt.tsv": `${GOOGLE}/third_party/nchlt_inlang/release/dictionaries/nchlt_afr.dict`,
  "af_google.scm": `${GOOGLE}/af/festvox/lexicon.scm`,
  "af_spelling.dic": `${LIBREOFFICE}/af_ZA/af_ZA.dic`,
  "af_spelling.aff": `${LIBREOFFICE}/af_ZA/af_ZA.aff`,
  // The full list, because Afrikaans has too few subtitles for a list of 50,000.
  "af_freq.txt":
    "https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/af/af_full.txt",
  "id.txt":
    "https://raw.githubusercontent.com/Wikidepia/indonesian_datasets/master/dictionary/wordlist/data/wordlist.txt",
  "en_dict.txt": "https://raw.githubusercontent.com/dwyl/english-words/master/words_alpha.txt",
  "en_block.txt":
    "https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/master/en",
  ...Object.fromEntries(
    ["en", "id", "de", "es", "fr", "tr", "pt"].map((l) => [
      `${l}_freq.txt`,
      `https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/${l}/${l}_50k.txt`,
    ]),
  ),
};

// Counted, not copied: they say how common a word is, and whether it is a name.
const WIKIPEDIAS = {
  su: "https://dumps.wikimedia.org/suwiki/latest/suwiki-latest-pages-articles.xml.bz2",
  jv: "https://dumps.wikimedia.org/jvwiki/latest/jvwiki-latest-pages-articles.xml.bz2",
};

const LENGTHS = [5, 6, 7];
// A word in this many unrelated European languages is probably a name or an
// international borrowing. Tuned by eye: ID needs the higher bar because
// Indonesian genuinely contains a lot of loanwords.
const ID_THRESHOLD = 4;
const SU_JV_THRESHOLD = 3;
const FREQ_CUT = 10_000; // ADR 0004's Answer Pool cut for EN, ID and AF
// The same cut for SU and JV. It is lower because these ranks count only words of 5 to 7 letters.
const WIKI_CUT = 5_000;
const WEB2 = "/usr/share/dict/web2";

const isWord = (s) => /^[a-z]+$/.test(s);

const REFRESH = process.argv.includes("--refresh");
const fromCache = [];

/** The path of the source on disk, fetched first when it is not there. */
async function fetchCached(name, url) {
  const path = `${CACHE}/${name}`;
  if (!REFRESH && existsSync(path)) {
    fromCache.push((await stat(path)).mtime);
    return path;
  }
  process.stderr.write(`fetching ${name}\n`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  // Write-then-rename: an interrupted run must not leave a truncated file that
  // the next run trusts. requireNonEmpty cannot catch that — truncated is not empty.
  await writeFile(`${path}.tmp`, res.body);
  await rename(`${path}.tmp`, path);
  return path;
}

const toLines = (text) =>
  text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
const wordSet = (text) => new Set(toLines(text).map(fold).filter(isWord));

/**
 * Folded word to the spelling a Player is shown after the Game (ADR 0004).
 * Sorted before folding so that when two accented headwords collapse onto one
 * key, the same one wins every run and the CSV does not churn.
 */
function displayMap(entries) {
  const byWord = new Map();
  for (const original of entries.toSorted()) {
    const folded = fold(original);
    if (isWord(folded) && !byWord.has(folded)) byWord.set(folded, original);
  }
  return byWord;
}

/**
 * Frequency files are "word count" per line; we only care about the ordering.
 * The rank counts accepted words, not lines — these files carry a few hundred
 * numerals and symbols in the first 10k, and counting lines would quietly
 * shrink FREQ_CUT below its stated size.
 */
const freqRank = (text) => {
  const ranks = new Map();
  let ordinal = 0;
  for (const line of toLines(text)) {
    const word = fold(line.split(" ")[0]);
    if (isWord(word) && !ranks.has(word)) ranks.set(word, ordinal++);
  }
  return ranks;
};

/** The spellings in a Google lexicon. It writes names and abbreviations with a capital. */
const lexiconWords = (tsv) =>
  toLines(tsv)
    .map((line) => line.split("\t")[0])
    .filter((spelling) => /^\p{Ll}/u.test(spelling));

/** The lower-case spellings in a Festival lexicon, where an entry starts with `("appel" nil`. */
const festivalWords = (scm) =>
  scm
    .matchAll(/^\("(\p{Ll}[^"]*)"/gmu)
    .map(([, spelling]) => spelling)
    .toArray();

/**
 * The lower-case spellings that a Hunspell spellchecker accepts. A line such as `vry/H` is a word
 * and the names of the rules that apply to it, and rule H makes `vryheid`. Each word gets one rule
 * at a time, so a word with both a prefix and a suffix is missing.
 */
function spellcheckerWords(dic, aff) {
  const rules = new Map();
  for (const line of toLines(aff)) {
    // A rule has five fields. The line that opens a group of rules has four.
    const [kind, name, strip, add, condition] = line.split(/\s+/);
    if (condition === undefined || (kind !== "SFX" && kind !== "PFX")) continue;
    const rule = {
      isSuffix: kind === "SFX",
      strip: strip === "0" ? "" : strip,
      add,
      applies: new RegExp(kind === "SFX" ? `(?:${condition})$` : `^(?:${condition})`, "u"),
    };
    rules.set(name, [...(rules.get(name) ?? []), rule]);
  }
  const words = [];
  for (const line of toLines(dic)) {
    const [word, names = ""] = line.split("/");
    if (!/^\p{Ll}/u.test(word)) continue;
    words.push(word);
    for (const rule of [...names].flatMap((name) => rules.get(name) ?? [])) {
      const { isSuffix, strip, add, applies } = rule;
      if (!applies.test(word)) continue;
      words.push(
        isSuffix ? word.slice(0, word.length - strip.length) + add : add + word.slice(strip.length),
      );
    }
  }
  return words;
}

const LOWER = /(?<![\p{L}\d'-])\p{Ll}{5,7}(?![\p{L}\d'-])/gu;
// Only in the middle of a sentence, because its first word has a capital too.
const CAPITALISED = /(?<=[\p{Ll},]\s(?:\[\[)?)\p{Lu}\p{Ll}{4,6}(?![\p{L}\d'-])/gu;
const WIKI_MARKUP = /&lt;.*?&gt;|\{\{.*?\}\}|\[\[[^\]|]*\||https?:\/\/\S+|[\w-]+\s*=/g;

function addTo(counts, matches) {
  for (const [match] of matches) {
    const word = fold(match);
    if (isWord(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
}

/**
 * Ranks the words of a Wikipedia by how often its articles use them, and finds the ones that are
 * written with a capital more often than without. Those are names.
 */
async function readWikipedia(path) {
  const lower = new Map();
  const capitalised = new Map();
  const bunzip2 = spawn("bunzip2", ["-c", path], { stdio: ["ignore", "pipe", "inherit"] });
  const closed = once(bunzip2, "close");
  let isArticle = false;
  for await (const line of createInterface({ input: bunzip2.stdout })) {
    if (line.includes("<ns>")) isArticle = line.includes("<ns>0<");
    // Short lines and lines that open with markup are headings, tables and metadata.
    if (!isArticle || line.length < 80 || /^\s*[|{!<]/.test(line)) continue;
    const prose = line.replace(WIKI_MARKUP, " ");
    addTo(lower, prose.matchAll(LOWER));
    addTo(capitalised, prose.matchAll(CAPITALISED));
  }
  const [code] = await closed;
  if (code !== 0) throw new Error(`bunzip2 ${path}: exit code ${code}`);

  const byCount = [...lower].toSorted((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return {
    rank: new Map(byCount.map(([word], index) => [word, index])),
    isName: (word) => (capitalised.get(word) ?? 0) > (lower.get(word) ?? 0),
  };
}

/** On a clash the first map wins, so a word is displayed as its best source spells it. */
const merge = (...maps) => new Map(maps.toReversed().flatMap((map) => map.entries().toArray()));

/** A silently-empty source yields plausible-looking empty output, so refuse it. */
function requireNonEmpty(label, collection) {
  const size = collection.size ?? collection.length;
  if (!size) throw new Error(`${label} parsed to nothing — a source has changed shape`);
  return collection;
}

if (!existsSync(WEB2)) {
  throw new Error(
    `No cased dictionary at ${WEB2} (macOS only). ADR 0004 makes it a build\n` +
      `dependency: without it the English Answer Pools keep their proper nouns.`,
  );
}

await mkdir(CACHE, { recursive: true });

const src = Object.fromEntries(
  await Promise.all(
    Object.entries(SOURCES).map(async ([n, u]) => [
      n,
      await readFile(await fetchCached(n, u), "utf8"),
    ]),
  ),
);
const wikipedias = Object.fromEntries(
  await Promise.all(
    Object.entries(WIKIPEDIAS).map(async ([l, u]) => {
      const wikipedia = await readWikipedia(await fetchCached(`${l}_wiki.xml.bz2`, u));
      requireNonEmpty(`${l} Wikipedia`, wikipedia.rank);
      return [l, wikipedia];
    }),
  ),
);

if (fromCache.length) {
  const oldest = new Date(Math.min(...fromCache)).toISOString().slice(0, 10);
  console.log(
    `${fromCache.length}/${Object.keys({ ...SOURCES, ...WIKIPEDIAS }).length} sources came from data/.cache, ` +
      `oldest fetched ${oldest}. Pass --refresh to refetch.\n`,
  );
}

const indonesian = requireNonEmpty("Indonesian wordlist", wordSet(src["id.txt"]));
const idRank = requireNonEmpty("id frequency list", freqRank(src["id_freq.txt"]));
const enRank = requireNonEmpty("en frequency list", freqRank(src["en_freq.txt"]));
const afRank = requireNonEmpty("af frequency list", freqRank(src["af_freq.txt"]));
const blocklist = requireNonEmpty("English blocklist", wordSet(src["en_block.txt"]));

// Only-ever-capitalised in a cased dictionary means proper noun (ADR 0004).
const web2Any = new Set();
const web2Lower = new Set();
for (const entry of toLines(await readFile(WEB2, "utf8"))) {
  web2Any.add(entry.toLowerCase());
  if (entry[0] === entry[0].toLowerCase()) web2Lower.add(entry.toLowerCase());
}
const isProperNoun = (w) => web2Any.has(w) && !web2Lower.has(w);

const crossLingual = ["en", "de", "es", "fr", "tr", "pt"].map((l) =>
  requireNonEmpty(`${l} frequency list`, new Set(freqRank(src[`${l}_freq.txt`]).keys())),
);
const crossCount = (w) => crossLingual.reduce((n, set) => n + (set.has(w) ? 1 : 0), 0);

const notAnswers = requireNonEmpty(
  "list of words that are not Answers",
  wordSet(await readFile(new URL("data/not-answers.txt", REPO), "utf8")),
);

// Words that a Player or we found missing. Each row says whether the word can be an Answer.
const extraWords = toLines(await readFile(new URL("data/extra-words.csv", REPO), "utf8"))
  .slice(1)
  .map((line) => {
    const [language, word, inAnswerPool] = line.split(",");
    return { language, word, isAnswer: inAnswerPool === "true" };
  });
requireNonEmpty("extra words", extraWords);
const extras = (language) =>
  displayMap(extraWords.filter((extra) => extra.language === language).map(({ word }) => word));
const extraAnswers = new Set(
  extraWords.filter(({ isAnswer }) => isAnswer).map(({ language, word }) => `${language} ${word}`),
);

const PREFIXES = ["", "di", "ku", "se", "ter", "ber", "be", "per", "pe", "me", "ke"];
const SUFFIXES = ["", "nya", "ku", "mu", "lah", "kah", "kan", "an", "i"];

/** Whether the word is an Indonesian word with a prefix, a suffix or both: `warna` in `warnai`. */
const isInflected = (word) =>
  PREFIXES.some(
    (prefix) =>
      word.startsWith(prefix) &&
      SUFFIXES.some((suffix) => {
        const base = word.slice(prefix.length, word.length - suffix.length);
        return word.endsWith(suffix) && base.length >= 3 && base !== word && indonesian.has(base);
      }),
  );

const english = displayMap(toLines(src["en_dict.txt"]));
const indonesianDisplay = merge(
  displayMap(toLines(src["id.txt"])),
  extras("id"),
  // The word list has few inflected words. These are the ones that film subtitles use.
  displayMap([...idRank.keys()].filter(isInflected)),
);

/** The sources of SU or JV, from the most trusted to the least. */
const regional = (language) => ({
  // Basic vocabulary, written for the language itself.
  core: displayMap(Object.keys(JSON.parse(src[`${language}_core.json`]))),
  // Broad, but with Indonesian and English words in it.
  google: displayMap(lexiconWords(src[`${language}_google.tsv`])),
  // Withdrawn by its author. Kept so that no word a Player can type today is refused tomorrow.
  old: displayMap(Object.keys(JSON.parse(src[`${language}_old.json`]))),
});
const regionals = { su: regional("su"), jv: regional("jv") };
for (const [language, sources] of Object.entries(regionals)) {
  for (const [name, words] of Object.entries(sources)) {
    requireNonEmpty(`${language} ${name} words`, words);
  }
}

/** The sources of AF, from the most trusted to the least. */
const afrikaans = {
  // Checked by hand by its authors, who took the names and the foreign words out.
  nchlt: displayMap(lexiconWords(src["af_nchlt.tsv"])),
  google: displayMap(festivalWords(src["af_google.scm"])),
  spelling: displayMap(spellcheckerWords(src["af_spelling.dic"], src["af_spelling.aff"])),
};
for (const [name, words] of Object.entries(afrikaans)) requireNonEmpty(`af ${name} words`, words);

/** The Dictionary for each language: everything typeable, pollution included. */
const dictionaries = {
  en: english,
  id: indonesianDisplay,
  su: merge(
    regionals.su.core,
    regionals.su.google,
    regionals.su.old,
    extras("su"),
    indonesianDisplay,
  ),
  jv: merge(regionals.jv.core, regionals.jv.google, regionals.jv.old, extras("jv")),
  af: merge(afrikaans.nchlt, afrikaans.google, afrikaans.spelling, extras("af")),
};
for (const [language, dictionary] of Object.entries(dictionaries)) {
  requireNonEmpty(`${language} dictionary`, dictionary);
}

/**
 * ADR 0004's Answer Pool, plus the mechanical filters. Each language narrows a
 * too-large dictionary by frequency. SU and JV also ask who vouches for a word:
 * the basic vocabulary can vouch for any, and Google only for one that is neither
 * Indonesian nor English. AF takes only what NCHLT vouches for. The cross-lingual test runs as a filter rather than
 * a review list because nobody is going to read the list — ADR 0004 says why.
 */
function answerPool(language, length) {
  const words = [...dictionaries[language].keys()].filter((w) => w.length === length);
  switch (language) {
    case "en": {
      const pool = words.filter((w) => enRank.get(w) < FREQ_CUT);
      return {
        pool,
        kept: pool.filter((w) => !isProperNoun(w) && !blocklist.has(w)),
      };
    }
    case "id": {
      const pool = words.filter(
        (w) => extraAnswers.has(`id ${w}`) || (indonesian.has(w) && idRank.get(w) < FREQ_CUT),
      );
      return {
        pool,
        kept: pool.filter((w) => crossCount(w) < ID_THRESHOLD && !notAnswers.has(w)),
      };
    }
    case "af": {
      const pool = words.filter(
        (w) => extraAnswers.has(`af ${w}`) || (afrikaans.nchlt.has(w) && afRank.get(w) < FREQ_CUT),
      );
      return {
        pool,
        kept: pool.filter((w) => !blocklist.has(w) && !notAnswers.has(w)),
      };
    }
    default: {
      const { core, google } = regionals[language];
      const { rank, isName } = wikipedias[language];
      const isEnglish = (w) => english.has(w) && enRank.has(w);
      const pool = words.filter(
        (w) =>
          extraAnswers.has(`${language} ${w}`) ||
          core.has(w) ||
          (google.has(w) && rank.get(w) < WIKI_CUT && !indonesian.has(w) && !isEnglish(w)),
      );
      return {
        pool,
        kept: pool.filter(
          (w) => crossCount(w) < SU_JV_THRESHOLD && !isName(w) && !notAnswers.has(w),
        ),
      };
    }
  }
}

const NAMES = { en: "English", id: "Indonesian", su: "Sundanese", jv: "Javanese", af: "Afrikaans" };
const rows = [];
const table = [];

for (const language of ["en", "id", "su", "jv", "af"]) {
  const dictionary = dictionaries[language];
  const line = { language, dictionary: 0, before: [], after: [] };
  for (const length of LENGTHS) {
    const { pool, kept } = answerPool(language, length);
    const answerable = new Set(kept);
    line.before.push(pool.length);
    line.after.push(kept.length);
    for (const word of [...dictionary.keys()].filter((w) => w.length === length).toSorted()) {
      line.dictionary++;
      rows.push([language, length, word, dictionary.get(word), answerable.has(word)]);
    }
  }
  table.push(line);
}

console.log("Answer Pools, before and after the mechanical filters:\n");
console.log("            Dictionary        5             6             7");
for (const { language, dictionary, before, after } of table) {
  const cells = LENGTHS.map(
    (_, i) => `${String(before[i]).padStart(5)}→${String(after[i]).padStart(5)}`,
  );
  console.log(
    `  ${NAMES[language].padEnd(11)}${String(dictionary).padStart(7)}   ${cells.join("  ")}`,
  );
}
const dropped = table.reduce((n, t) => n + t.before.reduce((a, b, i) => a + b - t.after[i], 0), 0);
console.log(`\n  ${dropped} words dropped by the filters in total.`);

// Every display is one token of letters and diacritics, so nothing in this CSV
// ever needs quoting — and the seed can therefore split on commas. Fail here if
// a source ever changes that, rather than writing a file the seed misreads.
const unquotable = rows.find(([, , , display]) => /[",\n]/.test(display));
if (unquotable) {
  throw new Error(`display needs quoting: ${JSON.stringify(unquotable)}`);
}

// Deterministic order, so re-running this shows only what actually changed.
const sorted = rows.toSorted(
  (a, b) => a[0].localeCompare(b[0]) || a[1] - b[1] || a[2].localeCompare(b[2]),
);
const csv =
  "language,length,word,display,in_answer_pool\n" +
  sorted.map((row) => row.join(",")).join("\n") +
  "\n";
await writeFile(OUT, csv);
console.log(`\nWrote ${OUT}\n  ${rows.length} rows, ${(csv.length / 1e6).toFixed(1)} MB`);
