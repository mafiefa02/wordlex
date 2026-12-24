import { LANGUAGES, LENGTHS, type Track } from "@wordlex/domain/track";
import { Effect, Schema } from "effect";
import { Route } from "effect/ui";

/**
 * The Track lives in the URL, so a Track is a link and the back button works.
 *
 * Each half falls back on its own: `?lang=jv&length=99` keeps Javanese and drops to 5 Tiles. The
 * Router leaves a half out of the links it prints while it holds its default.
 */
export const AppRoute = Route.union({
  Home: Route.make("/", {
    search: {
      lang: Schema.Literals(LANGUAGES).pipe(Schema.withDecodingDefaultKey(Effect.succeed("en"))),
      length: Schema.Literals(LENGTHS).pipe(Schema.withDecodingDefaultKey(Effect.succeed(5))),
    },
  }),
  NotFound: Route.make("/*"),
});

export const trackHref = ({ language, length }: Track) =>
  AppRoute.Home.href({ search: { lang: language, length } });
