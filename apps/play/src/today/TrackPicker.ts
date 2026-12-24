import { SHORT_NAMES, trackLabel, TRACKS } from "@wordlex/domain/track";
import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Popover } from "effect/ui/kit";
import { Today, Track } from "#api/Api";
import { icon } from "#components/icons";
import { letterTile } from "#components/letterTile";
import { finishedCount } from "./standing.ts";
import { finishedLabel, TrackList } from "./TrackList.ts";

const TrackPickerMessage = UiSchema.TaggedEnum({
  /** `byKeyboard` is false for a mouse or a finger. */
  ClickedTrigger: { byKeyboard: Schema.Boolean },
  RequestedOpenPopup: {},
  RequestedClosePopup: {},
  ChoseTrack: {},
});

const TrackPickerEvents = UiSchema.TaggedEnum({
  ToggledPopup: { open: Schema.Boolean },
});

/**
 * The Track being played, as a button that opens the Tracks of today.
 *
 * Focus goes back to the button when the panel closes, if the keyboard opened it. After a Track is
 * chosen it never does: a focused button owns Enter, and the next Enter is meant for the board.
 */
export const TrackPicker = Html.component({
  name: "TrackPicker",
  props: Schema.Struct({
    track: Track,
    today: Schema.UndefinedOr(Today),
    /** The page owns this, because an open popup takes every key from the board. */
    open: Schema.Boolean,
  }),
  model: Schema.Struct({ openedByKeyboard: Schema.Boolean }),
  message: TrackPickerMessage,
  events: TrackPickerEvents,
}).make({
  init: () => ({ openedByKeyboard: false }),
  update: {
    ClickedTrigger: ($, { byKeyboard }) => $.evolve({ openedByKeyboard: byKeyboard }),
    RequestedOpenPopup: ($) => $.emit(TrackPickerEvents.ToggledPopup({ open: true })),
    RequestedClosePopup: ($) => $.emit(TrackPickerEvents.ToggledPopup({ open: false })),
    ChoseTrack: ($) =>
      $.evolve({ openedByKeyboard: false }).emit(TrackPickerEvents.ToggledPopup({ open: false })),
  },
  view: (h, model) => {
    const { open, today, track } = h.props;
    const name = SHORT_NAMES[track.language];
    const finished = finishedLabel(today);

    return Popover(h, {
      props: { open, sideOffset: 6, finalFocus: model.openedByKeyboard },
      onEmit: {
        RequestedOpen: () => TrackPickerMessage.RequestedOpenPopup(),
        RequestedClose: () => TrackPickerMessage.RequestedClosePopup(),
        Settled: () => undefined,
      },
      view: (popover) =>
        h.div.class("contents").children(
          popover
            .trigger({ element: h.button.attr("type", "button") })
            .attr("aria-label", `${trackLabel(track)}. Change word`)
            .class("press hit relative flex h-10 cursor-pointer items-center gap-2 rounded-md px-1")
            .on("click", ({ clickCount }) =>
              TrackPickerMessage.ClickedTrigger({ byKeyboard: clickCount === 0 }),
            )
            .children(
              h.span
                .class("flex items-center gap-2 text-[15px] font-semibold sm:hidden")
                .children(
                  h.span.class("max-[359px]:hidden").children(letterTile(h, name.charAt(0))),
                  name,
                ),
              h.span
                .class("hidden gap-[3px] sm:flex")
                .children(
                  [...name.toUpperCase()].map((letter) =>
                    letterTile(h, letter, { size: "size-7" }),
                  ),
                ),
              h.span
                .class("sm:ml-0.5")
                .children(letterTile(h, String(track.length), { size: "size-6 sm:size-7" })),
              icon(h, "chevron-down", "size-4 stroke-[1.5] text-muted-foreground"),
              // Out of the flow, so that the button does not move when the count arrives.
              today !== undefined &&
                h.span
                  .class(
                    "absolute left-full ml-1 hidden text-muted-foreground tabular-nums sm:block",
                  )
                  .children(`${finishedCount(today)}/${TRACKS.length}`),
            ),
          popover.portal(h.div)?.children(
            popover.positioner(h.div.class("isolate z-50")).children(
              popover
                .popup(
                  h.div.class(
                    "pop flex max-h-[min(425px,var(--available-height))] flex-col rounded-xl bg-popover p-1 text-popover-foreground shadow-raised outline-hidden",
                  ),
                )
                .children(
                  h.div
                    .class("flex justify-between gap-4 px-2 pt-2 pb-1")
                    .children(
                      popover.title(h.h2).class("text-sm font-semibold").children("Today"),
                      finished !== undefined &&
                        h.span
                          .class("text-muted-foreground tabular-nums")
                          .children(`${finished} done`),
                    ),
                  h.div.class("min-h-0 overflow-y-auto overscroll-contain px-1.5 py-1").children(
                    TrackList(h, {
                      size: "panel",
                      track,
                      today,
                      onChoose: () => TrackPickerMessage.ChoseTrack(),
                    }),
                  ),
                ),
            ),
          ),
        ),
    });
  },
});
