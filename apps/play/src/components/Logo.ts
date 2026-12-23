import type { Html } from "effect/ui/html";

/*
  Four Tiles crossed, one per language hue, in the order the Dictionary lists them (en, id, su, jv).
  Everything is derived from the size of the box, so the mark is right at any scale. The Story card
  draws the same shape on a canvas.
*/
const TILES = [
  "top-0 left-0 bg-lang-en",
  "top-0 right-0 bg-lang-id",
  "bottom-0 left-0 bg-lang-su",
  "right-0 bottom-0 bg-lang-jv",
];

export const LogoMark = <M>(h: Html.H<M>, size: number) =>
  h.span
    .class("relative inline-block shrink-0")
    .attr("aria-hidden", "true")
    .style({ width: `${size}px`, height: `${size}px` })
    .children(
      TILES.map((tile) =>
        h.span.class("absolute rotate-45", tile).style({
          width: `${size * 0.456}px`,
          height: `${size * 0.456}px`,
          borderRadius: `${Math.max(1, size * 0.087)}px`,
        }),
      ),
    );

/** The mark and the wordmark. The wordmark is the accessible name. */
export const Logo = <M>(h: Html.H<M>, size: number) =>
  h.span
    .class("inline-flex items-center")
    .style({ gap: `${size * 0.33}px` })
    .children(
      LogoMark(h, size),
      h.span
        .class("font-bold tracking-[-0.045em] whitespace-nowrap")
        .style({ fontSize: `${size * 0.78}px` })
        .children("WORDLEX"),
    );
