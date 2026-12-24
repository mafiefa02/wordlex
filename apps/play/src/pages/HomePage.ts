import { nextDay, wordlexDay } from "@wordlex/domain/day";
import { LANGUAGES, trackLabel } from "@wordlex/domain/track";
import { Effect, Option, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlHead, HtmlSubscription } from "effect/ui/html";
import { AccountControl } from "#account/AccountControl";
import { Track } from "#api/Api";
import { SIDEBAR_QUERY } from "#breakpoints";
import { Logo } from "#components/Logo";
import { Game } from "#game/Game";
import { untilEndOf } from "#rollover";
import { SITE_URL } from "#site";
import { GetToday } from "#today/GetToday";
import { nextTrack, withoutEnding } from "#today/standing";
import { finishedLabel, trackKey, TrackLink, TrackList } from "#today/TrackList";
import { TrackPicker } from "#today/TrackPicker";

const Popup = Schema.Literals(["account", "tracks"]);

const HomePageMessage = UiSchema.TaggedEnum({
  ChangedTrack: { day: Schema.String },
  ChangedToday: { day: Schema.String },
  EndedDay: {},
  ClickedTrack: { track: Track },
  ToggledPopup: { popup: Popup, open: Schema.Boolean },
  ShowedSidebar: {},
  ToggledTurning: { turning: Schema.Boolean },
});

const ReadTodayAgain = Command.make("play/ReadTodayAgain", {}, () =>
  GetToday.invalidate().pipe(Effect.as(Component.noop)),
);

/*
  A sidebar from 900px, and a header below that. The parts are placed by area, so that there is one
  AccountControl for both. Two would open two dialogs.
*/
const PAGE = [
  "grid h-dvh grid-cols-[1fr_auto_1fr] grid-rows-[48px_minmax(0,1fr)] [grid-template-areas:'logo_picker_account'_'game_game_game']",
  "sidebar:grid-cols-[236px_minmax(0,1fr)] sidebar:grid-rows-[52px_minmax(0,1fr)_auto] sidebar:[grid-template-areas:'logo_game'_'today_game'_'account_game']",
];

export const HomePage = Html.component({
  name: "HomePage",
  props: Schema.Struct({ track: Track }),
  model: Schema.Struct({
    day: Schema.String,
    popup: Schema.NullOr(Popup),
    /** A row of the board is turning. The keyboard waits for it, and so does the list. */
    turning: Schema.Boolean,
  }),
  message: HomePageMessage,
  queries: {
    today: {
      query: GetToday,
      args: () => ({}),
      // A page that slept through the rollover hears of the new WordleX Day here.
      onChange: () => HomePageMessage.ChangedToday({ day: wordlexDay() }),
    },
  },
}).make({
  init: () => ({ day: wordlexDay(), popup: null, turning: false }),
  onPropsChange: () => HomePageMessage.ChangedTrack({ day: wordlexDay() }),
  update: {
    // The row that was turning went with the old Track.
    ChangedTrack: ($, { day }) => $.evolve({ day, turning: false }),
    ChangedToday: ($, { day }) => $.evolve({ day }),
    EndedDay: ($) => $.evolve({ day: nextDay }).run(ReadTodayAgain.make()),
    // The link would keep Enter, and the next Enter is meant for the board.
    ClickedTrack: ($, { track }) =>
      $.run(HtmlCommand.blur(TrackLink.at(trackKey(track)), () => Component.noop)),
    ToggledPopup: ($, { open, popup }) =>
      $.evolve({ popup: (current) => (open ? popup : current === popup ? null : current) }),
    ToggledTurning: ($, { turning }) => $.evolve({ turning }),
    // The button of the panel is gone, and an open panel would keep every key from the board.
    ShowedSidebar: ($) => $.evolve({ popup: (popup) => (popup === "tracks" ? null : popup) }),
  },
  subscriptions: ({ model }) => [
    Subscription.make("EndOfDay", model.day, (day) =>
      Stream.fromEffect(Effect.as(untilEndOf(day), HomePageMessage.EndedDay())),
    ),
    HtmlSubscription.onMediaQuery(SIDEBAR_QUERY, (matches) =>
      matches ? HomePageMessage.ShowedSidebar() : undefined,
    ),
  ],
  // Search never reads this page. The tags are for the preview of a link pasted into a chat.
  head: ({ props }) => [
    Head.title("WordleX"),
    HtmlHead.meta({ property: "og:title", content: `WordleX: ${trackLabel(props.track)}` }),
    HtmlHead.meta({
      property: "og:description",
      content: `A new word every day in ${LANGUAGES.length} languages. Free, no account needed.`,
    }),
    HtmlHead.meta({ property: "og:image", content: `${SITE_URL}/opengraph-image.png` }),
    HtmlHead.meta({ name: "twitter:card", content: "summary_large_image" }),
  ],
  view: (h, { day, popup, turning }) => {
    const { track } = h.props;
    const answered = Option.getOrUndefined(AsyncResult.value(h.queries.today));
    // An answer of an earlier WordleX Day says nothing about today.
    const known = answered?.day === day ? answered : undefined;
    const today = known && turning ? withoutEnding(known, track) : known;

    return h.div.class(...PAGE).children(
      h.header.class("contents").children(
        h.div
          .attr("aria-hidden", "true")
          .class(
            "border-b border-border [grid-area:1/1/2/-1] sidebar:border-r sidebar:border-b-0 sidebar:bg-sidebar sidebar:[grid-area:1/1/-1/2]",
          ),
        h.a
          .attrs({ href: SITE_URL, "aria-label": "WordleX home" })
          .class(
            "press hit ml-3 flex self-center justify-self-start rounded-sm [grid-area:logo] sidebar:ml-4",
          )
          .children(Logo(h)),
        h.div.class("self-center [grid-area:picker] sidebar:hidden").children(
          TrackPicker(h, {
            props: { track, today, open: popup === "tracks" },
            onEmit: {
              ToggledPopup: ({ open }) => HomePageMessage.ToggledPopup({ popup: "tracks", open }),
            },
          }),
        ),
        h.nav
          .attr("aria-label", "Today")
          .class("hidden min-h-0 flex-col px-2 [grid-area:today] sidebar:flex")
          .children(
            h.div
              .class("flex justify-between gap-4 px-2 pt-2 pb-1")
              .children(
                h.h2.class("text-sm font-semibold").children("Today"),
                h.span.class("text-muted-foreground tabular-nums").children(finishedLabel(today)),
              ),
            h.div
              .class(
                "min-h-0 overflow-y-auto overscroll-contain px-2 pb-2 [--cell:28px] pointer-coarse:[--cell:38px]",
              )
              .children(
                TrackList(h, {
                  size: "sidebar",
                  track,
                  today,
                  onChoose: (chosen) => HomePageMessage.ClickedTrack({ track: chosen }),
                }),
              ),
          ),
        h.div
          .class(
            "mr-3 self-center justify-self-end [grid-area:account] sidebar:m-0 sidebar:w-full sidebar:px-4 sidebar:pt-2 sidebar:pb-3",
          )
          .children(
            AccountControl(h, {
              props: { open: popup === "account" },
              onEmit: {
                ToggledPopup: ({ open }) =>
                  HomePageMessage.ToggledPopup({ popup: "account", open }),
              },
            }),
          ),
      ),
      // Keyed by Track, so that another Track is a new screen with nothing typed and no sheet.
      Game(h, {
        key: trackKey(track),
        props: { track, next: nextTrack(today, track) ?? null, popupOpen: popup !== null },
        onEmit: {
          ToggledTurning: ({ turning: turns }) =>
            HomePageMessage.ToggledTurning({ turning: turns }),
        },
      }),
    );
  },
});
