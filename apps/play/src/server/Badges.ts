import { type WordlexDay, wordlexDay } from "@wordlex/domain/day";
import { streak } from "@wordlex/domain/streak";
import { type Language, LANGUAGES, type Length } from "@wordlex/domain/track";
import { Array, DateTime, Effect, Record } from "effect";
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

/** Whether some single WordleX Day has `count` different values of `key` among its played Games. */
const inOneDay = (history: History, key: (game: PlayedGame) => string, count: number) =>
  [...Map.groupBy(played(history), ({ day }) => day).values()].some(
    (games) => distinct(games, key) === count,
  );

const wonIn = (language: Language) => (history: History) =>
  won(history).some((game) => game.language === language);
const wonForDays = (days: number) => (history: History, today: WordlexDay) =>
  streak(daysOf(won(history)), today).longest >= days;

/**
 * Every Badge, as the question that earns it (ADR 0011). Each is asked of the Player's whole
 * history every time, so a Badge added later is awarded for what they already did. The ids match
 * the rows of the `badge` table.
 */
export const BADGES: Readonly<Record<string, (history: History, today: WordlexDay) => boolean>> = {
  "first-win": (history) => won(history).length > 0,
  "first-win-en": wonIn("en"),
  "first-win-id": wonIn("id"),
  "first-win-su": wonIn("su"),
  "first-win-jv": wonIn("jv"),
  "all-four-in-a-day": (history) => inOneDay(history, languageOf, 4),
  "full-house": (history) => inOneDay(history, trackOf, 12),
  "all-twelve-tracks": (history) => distinct(played(history), trackOf) === 12,
  "streak-7": wonForDays(7),
  "streak-30": wonForDays(30),
  "streak-100": wonForDays(100),
  "week-of-one": (history, today) =>
    LANGUAGES.some((language) => {
      const days = daysOf(played(history).filter((game) => game.language === language));
      return streak(days, today).longest >= 7;
    }),
};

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
  const earned = Record.keys(Record.filter(BADGES, (isEarned) => isEarned(history, today)));
  if (!Array.isReadonlyArrayNonEmpty(earned)) return [];

  const sql = yield* SqlClient.SqlClient;
  return yield* sql<{ id: string; name: string; description: string }>`
    with awarded as (
      insert into badge_award ${sql.insert(Array.map(earned, (badge) => ({ player_id: playerId, badge })))}
      on conflict do nothing
      returning badge
    )
    select id, name, description from badge where id in (select badge from awarded) order by id
  `;
});
