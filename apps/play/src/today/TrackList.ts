import {
  guessBudget,
  LANGUAGE_NAMES,
  LANGUAGES,
  LENGTHS,
  SHORT_NAMES,
  type Track,
  trackLabel,
  TRACKS,
} from "@wordlex/domain/track";
import { Html } from "effect/ui/html";
import type { Today } from "#api/Api";
import { icon } from "#components/icons";
import { letterTile } from "#components/letterTile";
import { trackHref } from "#routes";
import { finishedCount, Standing, standingOn } from "./standing.ts";

export const trackKey = ({ language, length }: Track) => `${language}-${length}`;

/** The link of each Track, by `trackKey`. */
export const TrackLink = Html.ref("TrackLink", "a");

const describe = (track: Track, standing: Standing) => {
  const label = trackLabel(track);
  return Standing.match(standing, {
    Unknown: () => label,
    NotPlayed: () => `${label}, not played`,
    Playing: ({ guesses }) => `${label}, ${guesses} of ${guessBudget(track.length)} guesses used`,
    Won: ({ guesses }) => `${label}, solved in ${guesses}`,
    Lost: () => `${label}, not solved`,
  });
};

/** Never the colours of `exact` and `present`. Those only mean a Mark. */
const look = (standing: Standing, chosen: boolean) => {
  if (chosen) return "bg-foreground text-background";
  return Standing.isAnyOf(["Won", "Lost"])(standing)
    ? "bg-accent text-muted-foreground hover:text-foreground"
    : "inset-ring inset-ring-input hover:bg-accent";
};

/** In the sidebar a cell is a square, so it says one thing. */
const sidebarCell = <M>(h: Html.H<M>, { length }: Track, standing: Standing) =>
  Standing.match(standing, {
    Unknown: () => String(length),
    NotPlayed: () => String(length),
    Playing: () =>
      h.span
        .class(
          "after:absolute after:bottom-[3px] after:left-1/2 after:h-0.5 after:w-2 after:-translate-x-1/2 after:rounded-full after:bg-current",
        )
        .children(String(length)),
    Won: () => icon(h, "check", "size-3.5 stroke-2"),
    Lost: () => icon(h, "x", "size-3.5 stroke-2"),
  });

const panelCell = <M>(h: Html.H<M>, { length }: Track, standing: Standing) => {
  const score = (used: string, won = false) =>
    h.span
      .class(
        "flex items-center gap-0.5 text-2xs leading-[13px] text-muted-foreground in-aria-[current=true]:text-inherit in-aria-[current=true]:opacity-75",
      )
      .children(
        won && icon(h, "check", "size-[11px] stroke-[2.5]"),
        `${used}/${guessBudget(length)}`,
      );
  return h.span.class("grid justify-items-center leading-[18px]").children(
    String(length),
    Standing.match(standing, {
      Unknown: () => null,
      NotPlayed: () => null,
      Playing: ({ guesses }) => score(String(guesses)),
      Won: ({ guesses }) => score(String(guesses), true),
      Lost: () => score("X"),
    }),
  );
};

const ROW = {
  sidebar: "grid min-h-control-row grid-cols-[1fr_auto] items-center gap-2",
  panel:
    "grid grid-cols-[24px_minmax(108px,1fr)_auto] items-center gap-2.5 py-0.5 max-[359px]:gap-2",
};

const CELL = {
  sidebar: "size-(--cell) rounded-sm",
  panel: "h-[46px] w-[54px] rounded-md max-[359px]:w-[42px]",
};

/** How many Tracks are finished, beside the heading. Nothing while nobody knows. */
export const finishedLabel = (today: Today | undefined) =>
  today && `${finishedCount(today)} of ${TRACKS.length}`;

/** Every Track of today, one row per language. Each is a link, so a Track can be shared. */
export const TrackList = <M>(
  h: Html.H<M>,
  props: {
    readonly size: "panel" | "sidebar";
    readonly track: Track;
    /** Without it every Track is still a link, and says nothing about its Game. */
    readonly today: Today | undefined;
    readonly onChoose: (track: Track) => M;
  },
) => {
  const { size, today } = props;
  const chosen = trackKey(props.track);

  const cell = (track: Track) => {
    const key = trackKey(track);
    const standing = standingOn(today, track);
    const label = describe(track, standing);
    return h.a
      .key(key)
      .ref(TrackLink.at(key))
      .attrs({
        href: trackHref(track),
        "aria-current": key === chosen ? "true" : undefined,
        "aria-label": label,
        title: size === "sidebar" ? label : undefined,
      })
      .class(
        "press relative grid place-items-center tabular-nums",
        CELL[size],
        look(standing, key === chosen),
      )
      .on("click", props.onChoose(track))
      .children(
        size === "sidebar" ? sidebarCell(h, track, standing) : panelCell(h, track, standing),
      );
  };

  return h.ul.children(
    LANGUAGES.map((language) =>
      h.li
        .key(language)
        .class(ROW[size])
        .children(
          size === "panel" &&
            letterTile(h, SHORT_NAMES[language].charAt(0), {
              look: language === props.track.language ? "chosen" : "plain",
            }),
          h.span
            .class("font-medium whitespace-nowrap")
            .children(size === "sidebar" ? SHORT_NAMES[language] : LANGUAGE_NAMES[language]),
          h.span.class("flex gap-1").children(LENGTHS.map((length) => cell({ language, length }))),
        ),
    ),
  );
};
