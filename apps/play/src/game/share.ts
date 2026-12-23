import type { WordlexDay } from "@wordlex/domain/day";
import type { Mark } from "@wordlex/domain/mark";
import { guessBudget, LANGUAGE_NAMES, type Track } from "@wordlex/domain/track";
import type { Board } from "#api/Api";

/*
  What a finished Game says when it leaves the app, as text or as an image. Neither one carries
  letters or the Answer, not even after rollover (ADR 0028).
*/

/** Where a share sends its reader. */
export const PLAY_ADDRESS = "play.wordlex.afiefabd.com";

const SQUARE: Record<Mark, string> = { exact: "🟩", present: "🟨", absent: "⬛" };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A WordleX Day for a reader. The month is English on every Track. */
export const dayLabel = (day: WordlexDay) => {
  const [year, month, date] = day.split("-");
  return `${Number(date)} ${MONTHS[Number(month) - 1]} ${year}`;
};

export const resultLine = ({ guesses, status }: Board) =>
  status === "won" ? `Solved in ${guesses.length}.` : "Out of Guesses.";

/** Only the Guesses that were made: in a grid of text, a blank square reads as a Mark. */
export const shareText = (board: Board, { language, length }: Track) =>
  [
    `WORDLEX · ${LANGUAGE_NAMES[language]} ${length} Tiles`,
    `${dayLabel(board.day)} · ${board.status === "won" ? board.guesses.length : "X"}/${guessBudget(length)}`,
    "",
    ...board.guesses.map(({ marks }) => marks.map((mark) => SQUARE[mark]).join("")),
    "",
    PLAY_ADDRESS,
  ].join("\n");
