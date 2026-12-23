import { dayEndsAt } from "@wordlex/domain/day";
import { guessBudget, LANGUAGE_NAMES } from "@wordlex/domain/track";
import { DateTime, Effect, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Mount, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlFiles } from "effect/ui/html";
import { Board, Track } from "#api/Api";
import { buttonClass } from "#components/buttonClass";
import { LogoMark } from "#components/Logo";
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
 * A press anywhere else puts the sheet away: on the blurred board, or on the Track bar above it.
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
  "size-[15px] rounded-[3px] shadow-[inset_0_0_0_1px_var(--border)] motion-safe:animate-mini-in motion-safe:[animation-delay:calc(var(--i)*22ms)] data-mark:bg-(--mark-bg) data-mark:shadow-none";

/**
 * The result of a finished Game, built to be screenshotted.
 *
 * A lost Game keeps the Answer to itself until its WordleX Day is over, although the API sends it
 * as soon as the Game ends. Everyone has the same Daily, so a screenshot posted at noon would
 * spoil it for whoever has not played yet.
 */
export const ResultSheetNoDeps = Html.component({
  name: "ResultSheet",
  props: Schema.Struct({ board: Board, track: Track }),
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
    // One timer set for the rollover, not a clock that ticks.
    Subscription.make("EndOfDay", props.board.day, (day) =>
      Stream.fromEffect(
        Effect.gen(function* () {
          const now = yield* DateTime.now;
          yield* Effect.sleep(Math.max(0, dayEndsAt(day).getTime() - DateTime.toEpochMillis(now)));
          return ResultSheetMessage.EndedDay();
        }),
      ),
    ),
  ],
  view: (h, model) => {
    const { board, track } = h.props;
    const rows = Array.from({ length: guessBudget(track.length) }, (_, row) => row);
    const columns = Array.from({ length: track.length }, (_, column) => column);
    const card = AsyncResult.isSuccess(h.queries.card) ? h.queries.card.value : undefined;

    return h.section
      .attr("aria-label", "Result")
      .class(
        "motion-safe:animate-sheet-up fixed inset-x-0 bottom-0 z-20 mx-auto grid max-w-[540px] justify-items-center gap-3 rounded-t-xl border-t border-border bg-popover px-5 pt-6 pb-[calc(24px+env(safe-area-inset-bottom))] shadow-[0_-20px_50px_-30px_rgb(0_0_0/0.6)]",
      )
      .onMount(WatchOutsidePress())
      .children(
        h.p
          .class(
            "flex items-center gap-2 text-[11px] font-semibold tracking-[0.07em] text-muted-foreground uppercase",
          )
          .children(
            LogoMark(h, 14),
            `WordleX · ${LANGUAGE_NAMES[track.language]} ${track.length} Tiles`,
          ),
        h.h2.class("text-[22px] font-semibold tracking-[-0.02em]").children(resultLine(board)),
        board.status !== "won" &&
          model.dayOver &&
          board.answer !== undefined &&
          h.p.class("text-[22px] font-bold tracking-[0.06em] uppercase").children(board.answer),
        // Every row of the budget, so that it reads the same as the board behind it.
        h.div.class("grid gap-[3px]").children(
          rows.map((row) =>
            h.div
              .class("grid [grid-template-columns:repeat(var(--len),15px)] gap-[3px]")
              .style({ "--len": String(track.length) })
              .children(
                columns.map((column) =>
                  h.span
                    .class(CELL)
                    .style({ "--i": String(row * track.length + column) })
                    .attr("data-mark", board.guesses[row]?.marks[column]),
                ),
              ),
          ),
        ),
        h.p.class("text-sm text-muted-foreground").children("Next Daily at 00:00 WIB."),
        h.div.class("flex flex-wrap justify-center gap-2").children(
          h.button
            .attr("type", "button")
            .class(buttonClass("default", "lg"))
            .disabled(card === undefined)
            .on("click", () => card && ResultSheetMessage.ClickedShare({ card }))
            .children(
              AsyncResult.isFailure(h.queries.card)
                ? "Could not draw it"
                : model.shareable
                  ? "Share image"
                  : "Save image",
            ),
          // The label is the whole confirmation: a note would land on the sheet.
          h.button
            .attr("type", "button")
            .class(buttonClass("secondary", "lg"))
            .on("click", ResultSheetMessage.ClickedCopy())
            .children(model.copyLabel),
          h.button
            .attr("type", "button")
            .class(buttonClass("outline", "lg"))
            .on("click", ResultSheetMessage.ClickedClose())
            .children("Close"),
        ),
      );
  },
});

export const ResultSheet = ResultSheetNoDeps.pipe(Component.provide(GetStoryCard.layer));
