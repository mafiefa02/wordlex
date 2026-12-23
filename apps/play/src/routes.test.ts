import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { AppRoute } from "./routes.ts";

const trackOf = (url: string) => {
  const route = Option.getOrThrow(AppRoute.parse(url));
  return "search" in route && "lang" in route.search
    ? [route.search.lang, route.search.length]
    : undefined;
};

describe("the Track in the URL", () => {
  it.each([
    ["/", ["en", 5]],
    ["/?lang=jv&length=7", ["jv", 7]],
    // Each half falls back on its own.
    ["/?lang=jv&length=99", ["jv", 5]],
    ["/?lang=xx&length=6", ["en", 6]],
    ["/?lang=xx&length=abc", ["en", 5]],
    ["/?lang=su", ["su", 5]],
  ])("reads %s as %j", (url, track) => {
    expect(trackOf(url)).toEqual(track);
  });

  it("does not read another path as a Track", () => {
    expect(trackOf("/nowhere?lang=jv")).toBeUndefined();
  });
});
