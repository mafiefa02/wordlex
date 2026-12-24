import { Layer, Schema } from "effect";
import { Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ApiClient } from "#api/ApiClient";
import { GameLayer } from "#game/Game";
import { HomePage } from "#pages/HomePage";
import { AppRoute } from "#routes";
import { GetToday } from "#today/GetToday";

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
  view: (h, { route }) =>
    AppRoute.match(route, {
      Home: ({ search }) =>
        HomePage(h, { props: { track: { language: search.lang, length: search.length } } }),
      NotFound: () => h.main.class("p-6").children(h.h1("Page not found")),
    }),
});

export const App = AppNoDeps.pipe(
  Component.provide(Layer.merge(GameLayer, GetToday.layer).pipe(Layer.provide(ApiClient.layer))),
);
