import { wordlexDay } from "@wordlex/domain/day";
import { Schema } from "effect";
import { Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { AccountControl } from "#account/AccountControl";
import { Track } from "#api/Api";
import { Logo } from "#components/Logo";
import { HUE, TrackBar } from "#components/TrackBar";
import { Game } from "#game/Game";
import { SITE_URL } from "#site";

const HomePageMessage = UiSchema.TaggedEnum({
  ChangedTrack: { day: Schema.String },
  ToggledAccountPopup: { open: Schema.Boolean },
});

export const HomePage = Html.component({
  name: "HomePage",
  props: Schema.Struct({ track: Track }),
  model: Schema.Struct({ day: Schema.String, popupOpen: Schema.Boolean }),
  message: HomePageMessage,
}).make({
  init: () => ({ day: wordlexDay(), popupOpen: false }),
  onPropsChange: () => HomePageMessage.ChangedTrack({ day: wordlexDay() }),
  update: {
    ChangedTrack: ($, { day }) => $.evolve({ day }),
    ToggledAccountPopup: ($, { open }) => $.evolve({ popupOpen: open }),
  },
  head: () => [Head.title("WordleX")],
  view: (h, { day, popupOpen }) => {
    const { track } = h.props;
    return h.div.class("flex h-dvh flex-col", HUE[track.language]).children(
      h.header
        .class("flex items-center justify-between gap-3 border-b border-border px-4 py-2")
        .children(
          h.a
            .attrs({ href: SITE_URL, "aria-label": "WordleX home" })
            .class("rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50")
            .children(Logo(h, 22)),
          h.div.class("flex items-center gap-3").children(
            h.span.class("text-xs text-muted-foreground tabular-nums").children(day),
            AccountControl(h, {
              props: { open: popupOpen },
              onEmit: {
                ToggledPopup: ({ open }) => HomePageMessage.ToggledAccountPopup({ open }),
              },
            }),
          ),
        ),
      TrackBar(h, track),
      // Keyed by Track, so that another Track is a new screen with nothing typed and no sheet.
      Game(h, { key: `${track.language}-${track.length}`, props: { track, popupOpen } }),
    );
  },
});
