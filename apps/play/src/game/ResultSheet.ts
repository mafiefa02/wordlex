import { guessBudget, SHORT_NAMES, trackLabel } from "@wordlex/domain/track";
import { Effect, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Mount, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlFiles } from "effect/ui/html";
import { Board, Track } from "#api/Api";
import { buttonClass } from "#components/buttonClass";
import { icon } from "#components/icons";
import { untilEndOf } from "#rollover";
import { trackHref } from "#routes";
import { GetStoryCard } from "./GetStoryCard.ts";
import { resultLine, shareText } from "./share.ts";

export const ResultSheetMessage = UiSchema.TaggedEnum({
  PressedOutside: {},
  ClickedClose: {},
  ClickedShare: { card: Schema.instanceOf(File) },
  ClickedCopy: {},
  CopiedResult: {},
  FailedCopyResult: {},
  CompletedWaitWithCopyLabel: {},
  EndedDay: {},
});

export const ResultSheetEvents = UiSchema.TaggedEnum({ RequestedClose: {} });

/** True where a file can go to the share sheet, which is a browser's only way to Instagram. */
const canShareFiles = () =>
  navigator.canShare?.({ files: [new File([], "wordlex.png", { type: "image/png" })] }) ?? false;

export const ShareCard = Command.make(
  "play/ShareCard",
  { args: { card: Schema.instanceOf(File) } },
  Effect.fnUntraced(function* ({ card }) {
    const isDone =
      canShareFiles() &&
      (yield* Effect.promise(() =>
        navigator.share({ files: [card] }).then(
          () => true,
          // Closing the share sheet is a decision. Anything else falls through to the download,
          // which always works.
          (error: unknown) => error instanceof DOMException && error.name === "AbortError",
        ),
      ));
    if (!isDone) yield* HtmlFiles.download(card);
    return Component.noop;
  }),
);

export const CopyResult = Command.make(
  "play/CopyResult",
  { args: { text: Schema.String } },
  ({ text }) =>
    Effect.tryPromise({
      try: () => navigator.clipboard.writeText(text),
      catch: () => "Refused" as const,
    }).pipe(
      Effect.match({
        onSuccess: () => ResultSheetMessage.CopiedResult(),
        onFailure: () => ResultSheetMessage.FailedCopyResult(),
      }),
    ),
);

export const WaitWithCopyLabel = Command.make("play/WaitWithCopyLabel", { mode: "switch" }, () =>
  Effect.as(Effect.sleep("1800 millis"), ResultSheetMessage.CompletedWaitWithCopyLabel()),
);

/**
 * A press anywhere else puts the sheet away: on the blurred board, on the header, or on the sidebar.
 * It listens for the start of a press, so the press that opened the sheet cannot close it on the
 * way up, and a result can be dragged over to select it.
 */
export const WatchOutsidePress = Mount.makeStream("WatchOutsidePress", {}, (sheet: HTMLElement) =>
  Stream.fromEventListener<PointerEvent>(window, "pointerdown").pipe(
    // The main button only: a right-click must not take the sheet from under its own menu.
    Stream.filter(
      ({ button, target }) => button === 0 && !(target instanceof Node && sheet.contains(target)),
    ),
    Stream.map(() => ResultSheetMessage.PressedOutside()),
  ),
);

/* Empty by default, so an unspent Guess is an outline and a spent one is a Mark. */
const CELL =
  "size-[18px] rounded-[4px] inset-ring inset-ring-input motion-safe:animate-mini-in motion-safe:[animation-delay:calc(var(--i)*22ms)] data-mark:bg-(--mark-bg) data-mark:inset-ring-0";

/**
 * The result of a finished Game. The sheet is built to be screenshotted.
 *
 * A lost Game keeps the Answer to itself until its WordleX Day is over, although the API sends it
 * as soon as the Game ends. Everyone has the same Daily, so a screenshot posted at noon would
 * spoil it for whoever has not played yet.
 */
export const ResultSheetNoDeps = Html.component({
  name: "ResultSheet",
  props: Schema.Struct({
    board: Board,
    track: Track,
    /** The Track to go to from here, or null when none is left or nobody knows. */
    next: Schema.NullOr(Track),
    /**
     * A sheet over the board, or in place of the keyboard on a wide page. In place, the board is in
     * full view, so there is no small copy of it and nothing to close.
     */
    look: Schema.Literals(["sheet", "inPlace"]),
  }),
  model: Schema.Struct({
    copyLabel: Schema.Literals(["Copy result", "Copied", "Could not copy"]),
    dayOver: Schema.Boolean,
    shareable: Schema.Boolean,
  }),
  message: ResultSheetMessage,
  events: ResultSheetEvents,
  queries: {
    card: {
      query: GetStoryCard,
      args: ({ props }) => ({ board: props.board, track: props.track }),
    },
  },
}).make({
  init: () => ({ copyLabel: "Copy result", dayOver: false, shareable: canShareFiles() }),
  update: {
    PressedOutside: ($) => $.emit(ResultSheetEvents.RequestedClose()),
    ClickedClose: ($) => $.emit(ResultSheetEvents.RequestedClose()),
    ClickedShare: ($, { card }) => $.run(ShareCard.make({ card })),
    ClickedCopy: ($) => $.run(CopyResult.make({ text: shareText($.props.board, $.props.track) })),
    CopiedResult: ($) => $.evolve({ copyLabel: "Copied" }).run(WaitWithCopyLabel.make()),
    FailedCopyResult: ($) =>
      $.evolve({ copyLabel: "Could not copy" }).run(WaitWithCopyLabel.make()),
    CompletedWaitWithCopyLabel: ($) => $.evolve({ copyLabel: "Copy result" }),
    EndedDay: ($) => $.evolve({ dayOver: true }),
  },
  subscriptions: ({ props }) => [
    Subscription.make("EndOfDay", props.board.day, (day) =>
      Stream.fromEffect(Effect.as(untilEndOf(day), ResultSheetMessage.EndedDay())),
    ),
  ],
  view: (h, model) => {
    const { board, look, next, track } = h.props;
    const rows = Array.from({ length: guessBudget(track.length) }, (_, row) => row);
    const columns = Array.from({ length: track.length }, (_, column) => column);
    const card = AsyncResult.isSuccess(h.queries.card) ? h.queries.card.value : undefined;

    const copy = h.button
      .attr("type", "button")
      .class(buttonClass("neutral", "lg"))
      .on("click", ResultSheetMessage.ClickedCopy())
      // The label is the whole confirmation: a note would land under the sheet.
      .children(model.copyLabel);
    const share = h.button
      .attr("type", "button")
      .class(buttonClass(next === null ? "primary" : "neutral", "lg"))
      .disabled(card === undefined)
      .on("click", () => card && ResultSheetMessage.ClickedShare({ card }))
      .children(
        AsyncResult.isFailure(h.queries.card)
          ? "Could not draw it"
          : model.shareable
            ? "Share image"
            : "Save image",
      );
    const goNext =
      next !== null &&
      h.a
        .attr("href", trackHref(next))
        .class(buttonClass("primary", "lg"), "col-span-2")
        .children(`Next: ${SHORT_NAMES[next.language]}, ${next.length} letters`);
    const title = h.div
      .class("text-center")
      .children(
        h.h2.class("text-2xl").children(resultLine(board)),
        h.p.class("text-base text-muted-foreground").children(trackLabel(track)),
      );
    const answer =
      board.status !== "won" &&
      model.dayOver &&
      board.answer !== undefined &&
      h.p.class("text-2xl font-bold uppercase").children(board.answer);
    const newWords = h.p
      .class("text-base text-muted-foreground")
      .children("New words at 00:00 WIB");

    if (look === "inPlace") {
      return (
        h.section
          .attr("aria-label", "Result")
          // As tall as the keyboard, so that the board does not move when one replaces the other.
          .class(
            "motion-safe:animate-result-in grid min-h-[190px] content-start justify-items-center gap-4 px-4 pt-1 pb-3",
          )
          .children(
            title,
            answer,
            h.div.class("flex justify-center gap-2").children(copy, share, goNext),
            newWords,
          )
      );
    }

    return h.section
      .attr("aria-label", "Result")
      .class(
        "motion-safe:animate-sheet-up absolute inset-x-0 bottom-0 z-20 mx-auto grid max-h-full max-w-[440px] justify-items-center gap-4 overflow-y-auto overscroll-contain rounded-t-2xl bg-popover px-5 pt-6 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-overlay",
      )
      .onMount(WatchOutsidePress())
      .children(
        title,
        answer,
        // Every row of the budget, so that it reads the same as the board behind it.
        h.div.class("grid gap-1").children(
          rows.map((row) =>
            h.div.class("flex gap-1").children(
              columns.map((column) =>
                h.span
                  .class(CELL)
                  .style({ "--i": String(row * track.length + column) })
                  .attr("data-mark", board.guesses[row]?.marks[column]),
              ),
            ),
          ),
        ),
        newWords,
        h.div.class("grid w-full grid-cols-2 gap-2").children(goNext, copy, share),
        h.button
          .attrs({ type: "button", "aria-label": "Close" })
          .class(buttonClass("ghost", "icon"), "absolute top-3 right-3")
          .on("click", ResultSheetMessage.ClickedClose())
          .children(icon(h, "x", "size-4 stroke-[1.5]")),
      );
  },
});

export const ResultSheet = ResultSheetNoDeps.pipe(Component.provide(GetStoryCard.layer));
