import type { Html } from "effect/ui/html";

const LOOK = {
  plain: "bg-secondary inset-ring inset-ring-input",
  chosen: "bg-foreground text-background",
};

/** A small Tile that names something: a language by its letters, or a word length. */
export const letterTile = <M>(
  h: Html.H<M>,
  letter: string,
  { look = "plain", size = "size-6" }: { look?: keyof typeof LOOK; size?: string } = {},
) =>
  h.span
    .class(
      "grid shrink-0 place-items-center rounded-[14%] text-base leading-none font-bold tracking-normal",
      LOOK[look],
      size,
    )
    .attr("aria-hidden", "true")
    .children(letter);
