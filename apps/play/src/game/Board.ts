import { guessBudget, type Track } from "@wordlex/domain/track";
import type { Html } from "effect/ui/html";
import type { Board as BoardData } from "#api/Api";

/*
  A Tile is the smallest of three sizes: a cap, so a 5-Tile board is not slabs on a desktop, what
  the width of the viewport allows, and what its height allows. The height keeps a 6-Tile board,
  which has seven rows, from running under the keyboard on a phone.

  410px is everything above and below the board, with the Track bar on two lines. It includes the
  strip under the board, which always reserves two lines. Change one and change the other.

  The floor stops a very short viewport, such as a phone held sideways, from shrinking the board to
  nothing. The page scrolls there instead.
*/
const BOARD =
  "relative grid gap-1.5 [--tile:max(28px,min(60px,calc((min(100vw,540px)-32px-(var(--len)-1)*6px)/var(--len)),calc((100dvh-410px-(var(--rows)-1)*6px)/var(--rows))))]";

const ROW = "grid gap-1.5 [grid-template-columns:repeat(var(--len),var(--tile))]";

const TILE = [
  // `opacity` and `translate` are in the transition so that the waiting wave eases back when it
  // stops. Dropping an animation returns the Tile to its base value in one frame otherwise.
  "grid aspect-square w-(--tile) place-items-center rounded-md border border-border [font-size:calc(var(--tile)*0.46)] leading-none font-bold transition-[border-color,opacity,translate] duration-150 ease-out [backface-visibility:hidden]",
  "data-filled:border-foreground/45",
  // A ring, because a caret would repaint for as long as the board is open.
  "data-next:[border-color:color-mix(in_oklch,var(--hue),transparent_30%)] data-next:[box-shadow:inset_0_0_0_1px_color-mix(in_oklch,var(--hue),transparent_30%)]",
  "data-mark:border-transparent data-mark:bg-(--mark-bg) data-mark:text-(--mark-fg)",
  // Fainter while there is no board, so the grid reads as a frame and not as rows to fill.
  "data-blank:[border-color:color-mix(in_oklch,var(--border),transparent_45%)]",
].join(" ");

/**
 * The rows a message stands in, around the middle of the board. A budget with no middle pair gives
 * up a third row, so that the message is still centred.
 */
const middleRows = (budget: number) => {
  const half = Math.floor(budget / 2);
  return budget % 2 === 0 ? [half - 1, half] : [half - 1, half, half + 1];
};

const upTo = (count: number) => Array.from({ length: count }, (_, index) => index);

/**
 * The board, one row per Guess in the budget. Chain a message as children, and it stands in the
 * rows that `interrupted` empties.
 */
export const Board = <M>(
  h: Html.H<M>,
  props: {
    readonly length: Track["length"];
    readonly guesses: BoardData["guesses"];
    readonly typed: string;
    /** The row in the middle of its turn. */
    readonly revealing: number | null;
    readonly hopping: boolean;
    readonly shaking: boolean;
    /** The Guess has gone to the server and has not come back. */
    readonly pending: boolean;
    readonly over: boolean;
    /** False until there is a board. The Tiles draw faint, and no ring says "type here". */
    readonly ready: boolean;
    /** The rows a message needs are hidden, not dropped, so nothing moves when it arrives. */
    readonly interrupted: boolean;
  },
) => {
  const { guesses, hopping, length, revealing, typed } = props;
  const budget = guessBudget(length);
  const live = props.ready && !props.over ? guesses.length : -1;
  const hidden = props.interrupted ? middleRows(budget) : [];

  const tile = (row: number, column: number) => {
    const isLive = row === live;
    const guess = guesses[row];
    const mark = guess?.marks[column];
    const letter = (guess?.word.toUpperCase() ?? (isLive ? typed : "")).charAt(column);
    const turns = row === revealing;
    const hops = hopping && row === guesses.length - 1;
    const waits = isLive && props.pending;

    return h.div
      .class(
        TILE,
        turns && "motion-safe:animate-tile-flip",
        hops && "motion-safe:animate-tile-hop",
        waits && "motion-safe:animate-row-waiting",
        (turns || hops || waits) && "motion-safe:[animation-delay:calc(var(--i)*75ms)]",
      )
      .style({ "--i": String(column) })
      .attrs({
        "aria-label": mark && `${letter}, ${mark}`,
        "data-mark": mark,
        "data-blank": props.ready ? undefined : "",
        "data-filled": isLive && letter !== "" ? "" : undefined,
        "data-next": isLive && column === typed.length ? "" : undefined,
      })
      .children(letter);
  };

  return h.section
    .class(BOARD)
    .style({ "--len": String(length), "--rows": String(budget) })
    .attr("aria-label", "Board")
    .children(
      upTo(budget).map((row) =>
        h.div
          .class(
            ROW,
            hidden.includes(row) && "invisible",
            // Dimmed only for someone who asked for less motion. The Tiles carry the wait
            // otherwise, and both at once would take the word to a third of its contrast.
            row === live &&
              props.pending &&
              "motion-safe:animate-row-sent motion-reduce:opacity-60",
            row === live && props.shaking && "motion-safe:animate-row-shake",
          )
          .children(upTo(length).map((column) => tile(row, column))),
      ),
    );
};
