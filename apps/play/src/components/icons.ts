import type { Html } from "effect/ui/html";

/** Lucide paths, on its grid of 24. */
const PATHS = {
  check: ["M20 6 9 17l-5-5"],
  "chevron-down": ["m6 9 6 6 6-6"],
  delete: [
    "M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z",
    "m12 9 6 6",
    "m18 9-6 6",
  ],
  space: ["M22 17v1c0 .5-.5 1-1 1H3c-.5 0-1-.5-1-1v-1"],
  x: ["M18 6 6 18", "m6 6 12 12"],
};

/** The class gives the size and the stroke width. */
export const icon = <M>(h: Html.H<M>, name: keyof typeof PATHS, className: string) =>
  h.svg
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    })
    .class(className)
    .children(PATHS[name].map((d) => h.path.attr("d", d)));
