import { ImageResponse } from "@vercel/og";
import type { APIRoute } from "astro";

/*
  The card a link to this site unfurls with. The renderer accepts flexbox only, and no `oklch()`,
  so the dark palette is pinned here. Geist Regular is the one font it bundles.
*/
const INK = "#fafafa";
const MUTED = "#9a9aa4";
const CANVAS = "#16161a";
const OUTLINE = "#303038";
const MARK = { exact: "#17805f", present: "#d9a233", absent: "#3a3a41" };

/** en, id, su and jv: top left, top right, bottom left, bottom right. */
const HUES = ["#5289de", "#26a87f", "#c08a20", "#c44e9b"];

/** Marks only, never letters. Clients cache this image, so it outlives any WordleX Day. */
const ROW = ["exact", "absent", "present", "exact", "absent", "exact", "present"] as const;

const BOX = { display: "flex", boxSizing: "border-box" };

type Style = Record<string, string | number>;
type Node = { type: "div"; key: null; props: { style: Style; children: string | Node[] } };

function div(style: Style, children: string | Node[] = []): Node {
  return { type: "div", key: null, props: { style: { ...BOX, ...style }, children } };
}

/** The logo mark, in the proportions of `logo.svg`. */
function logo(edge: number): Node {
  const tile = edge * 0.456;
  const corners = [
    { top: 0, left: 0 },
    { top: 0, right: 0 },
    { bottom: 0, left: 0 },
    { bottom: 0, right: 0 },
  ];
  return div(
    { position: "relative", width: edge, height: edge },
    corners.map((corner, index) =>
      div({
        position: "absolute",
        ...corner,
        width: tile,
        height: tile,
        borderRadius: edge * 0.087,
        background: HUES[index] ?? INK,
        transform: "rotate(45deg)",
      }),
    ),
  );
}

const card = div(
  {
    flexDirection: "column",
    justifyContent: "space-between",
    width: "100%",
    height: "100%",
    padding: "52px 60px",
    background: CANVAS,
    color: INK,
  },
  [
    div({ flexDirection: "column", gap: 30 }, [
      div({ alignItems: "center", gap: 16 }, [
        logo(36),
        div({ fontSize: 28, letterSpacing: "-0.02em" }, "WordleX"),
      ]),
      div({ flexDirection: "column", letterSpacing: "-0.03em" }, [
        div({ fontSize: 56, lineHeight: 1.06 }, "More than one language."),
        div({ fontSize: 56, lineHeight: 1.06, color: MUTED }, "More than five letters."),
      ]),
    ]),
    div(
      { gap: 12 },
      ROW.map((mark) =>
        div({
          width: 144,
          height: 144,
          borderRadius: 20,
          background: MARK[mark],
          border: mark === "absent" ? `2px solid ${OUTLINE}` : "none",
        }),
      ),
    ),
    div({ fontSize: 27, color: MUTED }, "Twelve Tracks open every day. Free, no Account needed."),
  ],
);

export const GET: APIRoute = () => new ImageResponse(card, { width: 1200, height: 630 });
