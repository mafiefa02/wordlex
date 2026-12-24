import { type WordlexDay, wordlexDay } from "@wordlex/domain/day";
import { streak } from "@wordlex/domain/streak";
import { type Language, LANGUAGES, type Length, TRACKS } from "@wordlex/domain/track";
import { Array, DateTime, Effect } from "effect";
import { SqlClient } from "effect/sql";

/** One of a Player's Games, flattened to what a Badge can ask about. */
type PlayedGame = {
  day: WordlexDay;
  language: Language;
  length: Length;
  won: boolean;
  /** Zero means that Play was pressed and nothing was typed. */
  guesses: number;
};

type History = ReadonlyArray<PlayedGame>;

/** A Game counts as played once it has a Guess. Otherwise four presses of Play earn a Badge. */
const played = (history: History) => history.filter(({ guesses }) => guesses > 0);
const won = (history: History) => history.filter((game) => game.won);

const daysOf = (history: History) => history.map(({ day }) => day);
const trackOf = ({ language, length }: PlayedGame) => `${language}-${length}`;
const languageOf = ({ language }: PlayedGame) => language;
const distinct = (history: History, key: (game: PlayedGame) => string) =>
  new Set(history.map(key)).size;

/** Whether some single WordleX Day has at least `count` different values of `key` among its played Games. */
const inOneDay = (history: History, key: (game: PlayedGame) => string, count: number) =>
  [...Map.groupBy(played(history), ({ day }) => day).values()].some(
    (games) => distinct(games, key) >= count,
  );

const wonIn = (language: Language) => (history: History) =>
  won(history).some((game) => game.language === language);
const wonForDays = (days: number) => (history: History, today: WordlexDay) =>
  streak(daysOf(won(history)), today).longest >= days;

type Badge = {
  id: string;
  name: string;
  description: string;
  isEarned: (history: History, today: WordlexDay) => boolean;
};

/**
 * Every Badge, with the question that earns it (ADR 0011). Each is asked of the Player's whole
 * history every time, so a Badge added later is awarded for what they already did. `badge_award`
 * holds the ids, so an id never changes.
 */
export const BADGES: ReadonlyArray<Badge> = [
  {
    id: "first-win",
    name: "First Word",
    description: "Won your first Game.",
    isEarned: (history) => won(history).length > 0,
  },
  {
    id: "first-win-en",
    name: "English",
    description: "Won your first English Game.",
    isEarned: wonIn("en"),
  },
  {
    id: "first-win-id",
    name: "Bahasa Indonesia",
    description: "Won your first Indonesian Game.",
    isEarned: wonIn("id"),
  },
  {
    id: "first-win-su",
    name: "Basa Sunda",
    description: "Won your first Sundanese Game.",
    isEarned: wonIn("su"),
  },
  {
    id: "first-win-jv",
    name: "Basa Jawa",
    description: "Won your first Javanese Game.",
    isEarned: wonIn("jv"),
  },
  {
    id: "first-win-af",
    name: "Afrikaans",
    description: "Won your first Afrikaans Game.",
    isEarned: wonIn("af"),
  },
  {
    id: "all-four-in-a-day",
    name: "Four Languages",
    description: "Played four languages in one WordleX Day.",
    isEarned: (history) => inOneDay(history, languageOf, 4),
  },
  {
    id: "streak-7",
    name: "Seven Days",
    description: "A Streak of seven days.",
    isEarned: wonForDays(7),
  },
  {
    id: "streak-30",
    name: "Thirty Days",
    description: "A Streak of thirty days.",
    isEarned: wonForDays(30),
  },
  {
    id: "streak-100",
    name: "Hundred Days",
    description: "A Streak of a hundred days.",
    isEarned: wonForDays(100),
  },
  {
    id: "all-twelve-tracks",
    name: "Every Track",
    description: "Played every Track at least once.",
    isEarned: (history) => distinct(played(history), trackOf) === TRACKS.length,
  },
  {
    id: "full-house",
    name: "Full House",
    description: "Played every Daily in one WordleX Day.",
    isEarned: (history) => inOneDay(history, trackOf, TRACKS.length),
  },
  {
    id: "week-of-one",
    name: "Devotion",
    description: "Seven days in a row on one language.",
    isEarned: (history, today) =>
      LANGUAGES.some((language) => {
        const days = daysOf(played(history).filter((game) => game.language === language));
        return streak(days, today).longest >= 7;
      }),
  },
];

/** Every Game a Player has had, oldest first. Streaks and Badges are both read from this. */
export const playerHistory = Effect.fn("playerHistory")(function* (playerId: string) {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql<PlayedGame>`
    select d.day, d.language, d.length, g.status = 'won' as won,
      (select count(*)::int from guess where guess.game_id = g.id) as guesses
    from game g join daily d on d.id = g.daily_id
    where g.player_id = ${playerId}
    order by d.day
  `;
});

/** Records what the Player has earned and returns only what is new (ADR 0011). */
export const awardBadges = Effect.fn("awardBadges")(function* (playerId: string) {
  const history = yield* playerHistory(playerId);
  const today = wordlexDay(yield* DateTime.nowAsDate);
  const earned = BADGES.filter(({ isEarned }) => isEarned(history, today));
  if (!Array.isReadonlyArrayNonEmpty(earned)) return [];

  const sql = yield* SqlClient.SqlClient;
  const awarded = yield* sql<{ badge: string }>`
    insert into badge_award ${sql.insert(Array.map(earned, ({ id }) => ({ player_id: playerId, badge: id })))}
    on conflict do nothing
    returning badge
  `;
  const isNew = new Set(awarded.map(({ badge }) => badge));
  return earned
    .filter(({ id }) => isNew.has(id))
    .map(({ id, name, description }) => ({ id, name, description }));
});
