import { Effect, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Head, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { GetHealth } from "#queries/GetHealth";

const HomePageMessage = UiSchema.TaggedEnum({
  ClickedCheckAgain: {},
});

export const RefetchHealth = Command.make("play/RefetchHealth", { args: {} }, () =>
  Effect.as(GetHealth.invalidate(), Component.noop),
);

/** A placeholder. It proves that one page renders on the server and calls the API. */
export const HomePage = Html.component({
  name: "HomePage",
  props: Schema.Struct({}),
  model: Schema.Struct({}),
  message: HomePageMessage,
  queries: {
    health: { query: GetHealth, args: () => ({}) },
  },
}).make({
  init: () => ({}),
  update: {
    ClickedCheckAgain: ($) => $.run(RefetchHealth.make({})),
  },
  head: () => [Head.title("Play")],
  view: (h) =>
    h.main
      .class("mx-auto flex min-h-svh max-w-md flex-col items-start justify-center gap-4 p-6")
      .children(
        h.h1.class("text-2xl font-semibold").children("WordleX"),
        AsyncResult.match(h.queries.health, {
          onInitial: () => h.p.attr("role", "status").children("Checking the API…"),
          onFailure: () => h.p.attr("role", "alert").children("The API did not answer."),
          onSuccess: ({ value }) =>
            h.p
              .attr("role", "status")
              .children("Today is ", h.span.class("font-mono").children(value.day), "."),
        }),
        h.button
          .attr("type", "button")
          .class("rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground")
          .on("click", HomePageMessage.ClickedCheckAgain())
          .children("Check again"),
      ),
});
