import { LANGUAGES, LENGTHS, SHORT_NAMES, type Language, type Track } from "@wordlex/domain/track";
import type { Html } from "effect/ui/html";
import { AppRoute } from "#routes";

/** One class per language, so a pill differs from its neighbours by one token. */
export const HUE: Record<Language, string> = {
  en: "[--hue:var(--lang-en)]",
  id: "[--hue:var(--lang-id)]",
  su: "[--hue:var(--lang-su)]",
  jv: "[--hue:var(--lang-jv)]",
};

const PILL =
  "rounded-md px-2.5 py-[5px] text-sm font-medium no-underline transition-[background-color,color,box-shadow] duration-200 ease-out hover:bg-muted hover:text-foreground";

/*
  The chosen pill is tinted with its language's hue, so the bar says which language you are in
  without a second label. The length pills inherit `--hue` from the page.
*/
const CHOSEN =
  "text-foreground [background:color-mix(in_oklch,var(--hue),var(--background)_84%)] [box-shadow:inset_0_0_0_1px_color-mix(in_oklch,var(--hue),transparent_62%)]";

/** The twelve Tracks. Every pill is a link, so a Track can be shared. */
export const TrackBar = <M>(h: Html.H<M>, { language, length }: Track) => {
  const pill = (track: Track, chosen: boolean) =>
    h.a
      .attrs({
        href: AppRoute.Home.href({ search: { lang: track.language, length: track.length } }),
        "aria-current": chosen ? "true" : undefined,
      })
      .class(PILL, chosen ? CHOSEN : "text-muted-foreground");

  return h.nav
    .attr("aria-label", "Track")
    .class("flex flex-wrap items-center gap-1 border-b border-border px-4 py-2")
    .children(
      LANGUAGES.map((code) =>
        pill({ language: code, length }, code === language)
          .class(HUE[code])
          .children(SHORT_NAMES[code]),
      ),
      h.span.attr("aria-hidden", "true").class("mx-1.5 h-4 w-px bg-border"),
      LENGTHS.map((tiles) =>
        pill({ language, length: tiles }, tiles === length)
          .class("tabular-nums")
          .children(String(tiles)),
      ),
    );
};
