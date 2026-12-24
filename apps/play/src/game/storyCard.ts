import type { Mark } from "@wordlex/domain/mark";
import { guessBudget, LANGUAGE_NAMES, type Language, type Track } from "@wordlex/domain/track";
import { Effect } from "effect";
import type { Board } from "#api/Api";
import { dayLabel, PLAY_ADDRESS, resultLine } from "./share.ts";

const W = 1080;
const H = 1920;

/*
  Instagram covers the top ~250px and the bottom ~310px of a Story with its own
  chrome. Everything that has to be read sits between them.
*/
const BAND_TOP = 250;
const BAND_BOTTOM = H - 310;

/*
  The card pins its own palette instead of reading the theme tokens. A share is
  not a themed surface — "does the PNG follow dark mode?" is a question worth
  never having — and `oklch()` is not safe in a canvas fillStyle everywhere the
  tokens are. The values are the dark theme's, copied.
*/
const BG = "#09090b";
const FG = "#fafafa";
const MUTED = "#a1a1aa";
const LINE = "rgb(255 255 255 / 0.14)";
const MARKS: Record<Mark, string> = { exact: "#47c79c", present: "#c08a20", absent: "#2f3633" };
const HUES: Record<Language, string> = {
  en: "#5289de",
  id: "#26a87f",
  su: "#c08a20",
  jv: "#c44e9b",
};

const FAMILY = "'Geist Variable', system-ui, sans-serif";
const font = (weight: number, size: number) => `${weight} ${size}px ${FAMILY}`;

type Ink = { font: string; fill: string; track?: number; align?: CanvasTextAlign };

function write(ctx: CanvasRenderingContext2D, string: string, x: number, y: number, ink: Ink) {
  ctx.save();
  ctx.font = ink.font;
  ctx.fillStyle = ink.fill;
  ctx.textAlign = ink.align ?? "center";
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = `${ink.track ?? 0}px`;
  ctx.fillText(string, x, y);
  ctx.restore();
}

function measure(ctx: CanvasRenderingContext2D, string: string, face: string, track: number) {
  ctx.save();
  ctx.font = face;
  ctx.letterSpacing = `${track}px`;
  const width = ctx.measureText(string).width;
  ctx.restore();
  return width;
}

/* The logo mark, same geometry as `packages/ui`: four tiles at 0.456 of the box,
   rotated 45 degrees about their own centres, one per language hue in
   Dictionary order. */
function logoMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const tile = size * 0.456;
  const radius = Math.max(1, size * 0.087);
  const spots: [number, number, Language][] = [
    [x + tile / 2, y + tile / 2, "en"],
    [x + size - tile / 2, y + tile / 2, "id"],
    [x + tile / 2, y + size - tile / 2, "su"],
    [x + size - tile / 2, y + size - tile / 2, "jv"],
  ];
  for (const [cx, cy, language] of spots) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = HUES[language];
    ctx.beginPath();
    ctx.roundRect(-tile / 2, -tile / 2, tile, tile, radius);
    ctx.fill();
    ctx.restore();
  }
}

/** Mark and wordmark together, centred on `cx`. */
function lockup(ctx: CanvasRenderingContext2D, cx: number, y: number, size: number) {
  const gap = size * 0.33;
  const face = font(700, Math.round(size * 0.78));
  const track = size * -0.045;
  const left = cx - (size + gap + measure(ctx, "WORDLEX", face, track)) / 2;
  logoMark(ctx, left, y - size / 2, size);
  write(ctx, "WORDLEX", left + size + gap, y + size * 0.29, {
    font: face,
    fill: FG,
    track,
    align: "left",
  });
}

/** The board as Marks, with every row of the budget. An unspent row is an outline. */
function drawBoard(
  ctx: CanvasRenderingContext2D,
  guesses: Board["guesses"],
  length: Track["length"],
) {
  const budget = guessBudget(length);
  const gap = 16;
  const tile = (620 - (length - 1) * gap) / length;
  const width = tile * length + gap * (length - 1);
  const height = budget * tile + (budget - 1) * gap;
  const x = (W - width) / 2;
  const y = 620 + (1420 - 620 - height) / 2;

  for (let row = 0; row < budget; row++) {
    for (let column = 0; column < length; column++) {
      const mark = guesses[row]?.marks[column];
      ctx.beginPath();
      ctx.roundRect(
        x + column * (tile + gap),
        y + row * (tile + gap),
        tile,
        tile,
        Math.max(3, tile * 0.16),
      );
      if (mark === undefined) {
        ctx.strokeStyle = LINE;
        ctx.lineWidth = Math.max(2, tile * 0.035);
        ctx.stroke();
      } else {
        ctx.fillStyle = MARKS[mark];
        ctx.fill();
      }
    }
  }
}

function drawCard(ctx: CanvasRenderingContext2D, board: Board, { language, length }: Track) {
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  lockup(ctx, W / 2, BAND_TOP + 80, 54);
  write(ctx, `${LANGUAGE_NAMES[language]} · ${length} Tiles`, W / 2, 432, {
    font: font(600, 30),
    fill: MUTED,
    track: 2.4,
  });
  write(ctx, resultLine(board), W / 2, 552, { font: font(600, 76), fill: FG, track: -1.6 });

  drawBoard(ctx, board.guesses, length);

  write(ctx, dayLabel(board.day), W / 2, BAND_BOTTOM - 110, { font: font(500, 30), fill: MUTED });
  write(ctx, PLAY_ADDRESS, W / 2, BAND_BOTTOM - 38, {
    font: font(500, 28),
    fill: MUTED,
    track: 1.2,
  });
}

/**
 * The result as a 1080x1920 image for a Story: the lockup, the Track, what happened, the board
 * and the WordleX Day.
 */
export const storyCard = Effect.fn("storyCard")(function* (board: Board, track: Track) {
  // A canvas falls back to a system font without a word when it does not have the one it was told
  // to use, so each weight is loaded before the first stroke.
  yield* Effect.forEach(
    [font(700, 42), font(600, 76), font(500, 30)],
    (face) => Effect.promise(() => document.fonts.load(face)),
    { concurrency: "unbounded", discard: true },
  );
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = yield* Effect.fromNullishOr(canvas.getContext("2d"));
  drawCard(ctx, board, track);
  const image = yield* Effect.promise(
    () => new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png")),
  );
  return new File(
    [yield* Effect.fromNullishOr(image)],
    // ISO, because a file name is sorted and not read.
    `wordlex-${track.language}-${track.length}-${board.day}.png`,
    { type: "image/png" },
  );
});
