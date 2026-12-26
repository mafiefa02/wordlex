import type { Mark } from "@wordlex/domain/mark";
import type { Html } from "effect/ui/html";
import type { Board } from "#api/Api";
import { icon } from "#components/icons";

const ROWS = [[..."QWERTYUIOP"], [..."ASDFGHJKL", "Space"], ["Enter", ..."ZXCVBNM", "Delete"]];

const KEY =
  "grid h-[54px] min-w-0 place-items-center rounded-md bg-key font-semibold transition-[background-color,color,translate] duration-200 ease-out select-none active:translate-y-0.5 active:brightness-[.88] data-mark:bg-(--mark-bg) data-mark:text-(--mark-fg)";
const LETTER = "max-w-[46px] flex-1 text-[15px]";
const WIDE = "max-w-[70px] flex-[1.55] text-sm";

const RANK: Record<Mark, number> = { absent: 0, present: 1, exact: 2 };

/** The strongest Mark each letter has earned. */
const bestMarks = (guesses: Board["guesses"]) => {
  const best = new Map<string, Mark>();
  for (const { marks, word } of guesses) {
    for (const [index, letter] of [...word.toUpperCase()].entries()) {
      const mark = marks[index];
      const held = best.get(letter);
      if (mark !== undefined && (held === undefined || RANK[mark] > RANK[held])) {
        best.set(letter, mark);
      }
    }
  }
  return best;
};

/**
 * The keys on the screen. `guesses` holds only the rows that have finished turning, so that the
 * keyboard does not answer ahead of the board.
 *
 * Until `ready` it is `inert` as well as dimmed. Dimming alone would leave keys that take focus
 * and do nothing.
 */
export const Keyboard = <M>(
  h: Html.H<M>,
  props: {
    readonly guesses: Board["guesses"];
    readonly ready: boolean;
    readonly onPress: (key: string) => M;
  },
) => {
  const marks = bestMarks(props.guesses);

  return h.div
    .class(
      "mx-auto grid w-full max-w-[540px] gap-1.5 px-1.5 pt-1 pb-[calc(12px+env(safe-area-inset-bottom))]",
      !props.ready && "opacity-45",
    )
    .attr("inert", props.ready ? undefined : "")
    .children(
      ROWS.map((row) =>
        h.div.class("flex justify-center gap-[5px]").children(
          row.map((key) =>
            h.button
              .class(KEY, key === "Enter" || key === "Delete" ? WIDE : LETTER)
              .attrs({
                type: "button",
                "aria-label": key,
                "data-mark": marks.get(key),
              })
              // Focus would give the Player's next physical Enter or Space to this key.
              .on("mousedown", () => undefined, { preventDefault: "always" })
              .on("click", () => props.onPress(key))
              .children(
                key === "Delete"
                  ? icon(h, "delete", "size-5 stroke-[1.5]")
                  : key === "Space"
                    ? icon(h, "space", "size-5 stroke-[1.5]")
                    : key,
              ),
          ),
        ),
      ),
    );
};
