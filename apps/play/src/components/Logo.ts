import type { Html } from "effect/ui/html";

/** Four Tiles crossed, as in `logo.svg` of `packages/ui`. The Story card draws the same shape. */
const TILES = [
  { x: "0", y: "0", transform: "rotate(45 22.8 22.8)" },
  { x: "54.4", y: "0", transform: "rotate(45 77.2 22.8)" },
  { x: "0", y: "54.4", transform: "rotate(45 22.8 77.2)" },
  { x: "54.4", y: "54.4", transform: "rotate(45 77.2 77.2)" },
];

/** The mark, and the wordmark where there is room for it. Whatever holds it gives the name. */
export const Logo = <M>(h: Html.H<M>) =>
  h.span.class("inline-flex items-center gap-2").children(
    h.svg
      .attrs({ viewBox: "0 0 100 100", fill: "currentColor", "aria-hidden": "true" })
      .class("size-5 shrink-0 overflow-visible")
      .children(
        TILES.map((tile) => h.rect.attrs({ ...tile, width: "45.6", height: "45.6", rx: "8.7" })),
      ),
    h.span
      .class("hidden text-lg font-bold tracking-[-0.03em] whitespace-nowrap sm:inline")
      .children("WORDLEX"),
  );
