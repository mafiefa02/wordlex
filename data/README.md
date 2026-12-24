# The word lists

`words.csv` holds every word of every Track, and `in_answer_pool` marks the ones that can be an
Answer. `node scripts/build-words.mjs` writes it. Do not edit it by hand, because the next run
would undo the edit. ADR 0004 in `docs/decisions.md` explains the choices.

`not-answers.txt` lists words that can be typed but are never an Answer in Indonesian,
Sundanese, Javanese or Afrikaans. `extra-words.csv` adds words that every source lacks. Both are edited by hand.

## Sources and credits

| Source | Used for | Licence |
|---|---|---|
| [Google language resources](https://github.com/google/language-resources), Javanese lexicon, © 2018 Google Inc. | Javanese | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Google language resources](https://github.com/google/language-resources), Sundanese lexicon | Sundanese | [Apache 2.0](https://github.com/google/language-resources/blob/master/LICENSE), the licence of the repository. The file has no notice of its own. |
| [NCHLT-inlang pronunciation dictionaries](https://github.com/google/language-resources/tree/master/third_party/nchlt_inlang), by Marelie Davel, Willem Basson, Charl van Heerden and Etienne Barnard | Afrikaans, and which words can be an Answer | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| [Google language resources](https://github.com/google/language-resources), Afrikaans lexicon | Afrikaans | Apache 2.0, the licence of the repository. The file has no notice of its own. |
| [LibreOffice Afrikaans spellchecker](https://github.com/LibreOffice/dictionaries/tree/master/af_ZA), © 1993, 2003 Bernard A Nieuwoudt, © 1998 Danie Viljoen, © 2003 Dwayne Bailey, © 2024 Kris van der Merwe | Typed words in Afrikaans | [LGPL 2.1 or later](https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html) |
| [Saka-NLP](https://github.com/Muhammad-Ikhwan-Fathulloh/Saka-NLP) 0.4.0 | Sundanese and Javanese basic vocabulary | MIT |
| Saka-NLP 0.2.8 | Older Sundanese and Javanese words | MIT when published. Version 0.4.0 replaced this data because it came from third parties. |
| [Wikidepia word list](https://github.com/Wikidepia/indonesian_datasets) | Indonesian, and typed words in Sundanese | None stated |
| [dwyl/english-words](https://github.com/dwyl/english-words) | English | Unlicense |
| [FrequencyWords](https://github.com/hermitdave/FrequencyWords) | How common an English, Indonesian or Afrikaans word is, and inflected Indonesian words | CC BY-SA 4.0 for the content |
| [LDNOOBW](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words) | Words that are never an English or Afrikaans Answer | CC BY 4.0 |
| Sundanese and Javanese Wikipedia | How common a word is, and whether it is a name. No text is copied. | CC BY-SA 4.0 |

From the Google lexicons and the NCHLT dictionary we keep only the lower-case spellings of 5, 6 or 7
letters, without the pronunciations. From the spellchecker we keep the lower-case words of those
lengths, with its rules for endings and prefixes applied.
