import iconUrl from "@wordlex/ui/assets/icon.svg";
import { Layer, Schema } from "effect";
import { Component, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlHead } from "effect/ui/html";
import { ApiClient } from "#api/ApiClient";
import { HomePage } from "#pages/HomePage";
import { GetHealth } from "#queries/GetHealth";
import { AppRoute } from "#routes";

const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
});

const AppNoDeps = Html.component({
  name: "App",
  props: Schema.Struct({ route: AppRoute }),
  model: Schema.Struct({ route: AppRoute }),
  message: AppMessage,
}).make({
  init: ($) => ({ route: $.props.route }),
  update: {
    ChangedRoute: (_, { route }) => ({ route }),
  },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
  ],
  head: () => [
    Head.titleTemplate((title) => `${title} · WordleX`),
    HtmlHead.lang("en"),
    HtmlHead.link({ rel: "icon", href: iconUrl, type: "image/svg+xml" }),
  ],
  view: (h, { route }) =>
    AppRoute.match(route, {
      Home: () => HomePage(h, { key: AppRoute.printPath(route), props: {} }),
      NotFound: () => h.main.class("p-6").children(h.h1("Page not found")),
    }),
});

export const App = AppNoDeps.pipe(
  Component.provide(GetHealth.layer.pipe(Layer.provide(ApiClient.layer))),
);
