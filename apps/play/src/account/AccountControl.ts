import { Effect, Layer, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Avatar, Dialog, Popover } from "effect/ui/kit";
import type { Profile } from "#api/Api";
import { ApiClient } from "#api/ApiClient";
import { buttonClass } from "#components/buttonClass";
import { BoardSnapshots } from "#game/BoardSnapshots";
import { SITE_URL } from "#site";
import { GetAccount } from "./GetAccount.ts";

export const AccountControlMessage = UiSchema.TaggedEnum({
  /** `byKeyboard` is false for a mouse or a finger. */
  ClickedTrigger: { byKeyboard: Schema.Boolean },
  RequestedOpenPopup: {},
  RequestedClosePopup: {},
  ClickedContinueWithGoogle: {},
  FailedSignIn: {},
  ClickedSignOut: {},
});

export const AccountControlEvents = UiSchema.TaggedEnum({
  ToggledPopup: { open: Schema.Boolean },
});

/**
 * Starts a sign-in with Google, the only way in (ADR 0025). Google's half is a visit to its own
 * page, so on success the browser leaves, and there is nothing to report.
 *
 * `/api/auth/*` answers in the shape of the sign-in library, so the typed client does not have it.
 */
export class SignIn extends Command.Service<SignIn>()("play/SignIn", {
  success: Schema.Union([AccountControlMessage, Component.Noop]),
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;
      return () =>
        HttpClientRequest.post("/api/auth/sign-in/social").pipe(
          // Back to the Track they were on.
          HttpClientRequest.bodyJsonUnsafe({ provider: "google", callbackURL: location.href }),
          http.execute,
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Struct({ url: Schema.String }))),
          Effect.match({
            onSuccess: ({ url }) => {
              location.assign(url);
              return Component.noop;
            },
            onFailure: () => AccountControlMessage.FailedSignIn(),
          }),
        );
    }),
  );
}

/**
 * Ends the session and loads the page again, so that the header and the board ask the API who is
 * left. A sign-out that fails does the same, and then shows the Account still signed in.
 */
export class SignOut extends Command.Service<SignOut>()("play/SignOut", {}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient;
      return () =>
        Effect.gen(function* () {
          yield* (yield* BoardSnapshots).clear;
          yield* HttpClientRequest.post("/api/auth/sign-out").pipe(
            HttpClientRequest.bodyJsonUnsafe({}),
            http.execute,
            Effect.ignore,
          );
          location.reload();
        });
    }),
  );
}

const AccountControlDef = Html.component({
  name: "AccountControl",
  /** The page owns this, because an open popup takes every key from the board. */
  props: Schema.Struct({ open: Schema.Boolean }),
  model: Schema.Struct({
    /** Stays true while the browser leaves for Google, so that a second press does nothing. */
    signingIn: Schema.Boolean,
    signInFailed: Schema.Boolean,
    openedByKeyboard: Schema.Boolean,
  }),
  message: AccountControlMessage,
  events: AccountControlEvents,
  queries: { account: { query: GetAccount, args: () => ({}) } },
});

type H = Html.H<typeof AccountControlMessage.Type>;

const popupEvents = {
  RequestedOpen: () => AccountControlMessage.RequestedOpenPopup(),
  RequestedClose: () => AccountControlMessage.RequestedClosePopup(),
  Settled: () => undefined,
};

const openedBy = ({ clickCount }: Html.ClickPayload) =>
  AccountControlMessage.ClickedTrigger({ byKeyboard: clickCount === 0 });

/** Google requires its own mark on the button that starts a Google sign-in. */
const GoogleMark = (h: H) =>
  h.svg
    .attrs({ viewBox: "0 0 48 48", "aria-hidden": "true" })
    .class("size-4")
    .children(
      h.path.attrs({
        fill: "#4285F4",
        d: "M45.1 24.5c0-1.6-.1-3.2-.4-4.7H24v8.9h11.8a10 10 0 0 1-4.4 6.6v5.5h7.1c4.1-3.8 6.6-9.4 6.6-16.3z",
      }),
      h.path.attrs({
        fill: "#34A853",
        d: "M24 46c6 0 11-2 14.5-5.2l-7.1-5.5c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.7A22 22 0 0 0 24 46z",
      }),
      h.path.attrs({
        fill: "#FBBC05",
        d: "M11.8 28.4a13.2 13.2 0 0 1 0-8.4v-5.7H4.5a22 22 0 0 0 0 19.8l7.3-5.7z",
      }),
      h.path.attrs({
        fill: "#EA4335",
        d: "M24 9.5c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 2.9 30 1 24 1A22 22 0 0 0 4.5 14.3l7.3 5.7c1.7-5.2 6.5-9 12.2-9z",
      }),
    );

const legalLink = (h: H, page: string, label: string) =>
  h.a
    .attr("href", `${SITE_URL}/${page}`)
    .class("underline underline-offset-2 hover:text-foreground")
    .children(label);

/** There is no separate sign-up: a first sign-in is what makes the Account. */
const signInDialog = AccountControlDef.fragment((h, model: typeof AccountControlDef.model.Type) =>
  Dialog(h, {
    props: { open: h.props.open, finalFocus: model.openedByKeyboard },
    onEmit: popupEvents,
    view: (dialog) =>
      h.div.class("contents").children(
        dialog
          .trigger(h.button.attr("type", "button").class(buttonClass("outline-on-dark")))
          .on("click", openedBy)
          .children("Sign in"),
        dialog.portal(h.div)?.children(
          dialog.backdrop(
            h.div.class(
              "fixed inset-0 isolate z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs data-closed:animate-fade-out data-open:animate-fade-in",
            ),
          ),
          dialog
            .popup(
              h.div.class(
                "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none data-closed:animate-popup-out data-open:animate-popup-in sm:max-w-90",
              ),
            )
            .children(
              h.div
                .class("flex flex-col gap-5")
                .children(
                  h.div
                    .class("flex flex-col gap-2")
                    .children(
                      dialog
                        .title(h.h2)
                        .class("font-heading text-2xl font-semibold tracking-[-0.02em]")
                        .children("Sign in to WordleX"),
                      dialog
                        .description(h.p)
                        .class("text-sm text-muted-foreground")
                        .children(
                          "An Account is what makes a history last beyond the day — Streaks and Badges, kept. Today’s Games come with you.",
                        ),
                    ),
                  h.button
                    .attr("type", "button")
                    .class(buttonClass("default", "lg"), "w-full")
                    .disabled(model.signingIn)
                    .on("click", AccountControlMessage.ClickedContinueWithGoogle())
                    .children(GoogleMark(h), "Continue with Google"),
                  model.signInFailed &&
                    h.p
                      .attr("role", "alert")
                      .class("text-sm text-destructive")
                      .children("That did not go through. Try again in a moment."),
                  h.p
                    .class("text-xs text-muted-foreground")
                    .children(
                      "By signing in you agree to the ",
                      legalLink(h, "tos", "terms"),
                      " and the ",
                      legalLink(h, "privacy", "privacy policy"),
                      ".",
                    ),
                ),
              dialog
                .close(h.button.attr("type", "button"))
                .class(buttonClass("ghost", "icon-sm"), "absolute top-2 right-2")
                .children(
                  h.svg
                    .attrs({
                      viewBox: "0 0 24 24",
                      fill: "none",
                      stroke: "currentColor",
                      "stroke-width": "2",
                      "stroke-linecap": "round",
                      "stroke-linejoin": "round",
                      "aria-hidden": "true",
                    })
                    .class("size-4")
                    .children(h.path.attr("d", "M18 6 6 18"), h.path.attr("d", "m6 6 12 12")),
                  h.span.class("sr-only").children("Close"),
                ),
            ),
        ),
      ),
  }),
);

const accountMenu = AccountControlDef.fragment(
  (h, model: typeof AccountControlDef.model.Type, account: typeof Profile.Type.account) =>
    Popover(h, {
      props: {
        open: h.props.open,
        align: "end",
        sideOffset: 4,
        finalFocus: model.openedByKeyboard,
      },
      onEmit: popupEvents,
      view: (popover) =>
        h.div.class("contents").children(
          popover
            .trigger({ element: h.button.attr("type", "button") })
            .class("rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50")
            .on("click", openedBy)
            .children(
              Avatar(h, {
                props: { src: account.image ?? undefined },
                view: (avatar) =>
                  avatar
                    .root(h.span)
                    .class(
                      "relative flex size-8 shrink-0 rounded-full select-none after:absolute after:inset-0 after:rounded-full after:border after:border-border after:mix-blend-darken dark:after:mix-blend-lighten",
                    )
                    .children(
                      avatar
                        .image(h.img.attr("alt", ""))
                        ?.class("aspect-square size-full rounded-full object-cover"),
                      avatar
                        .fallback(h.span)
                        ?.class(
                          "flex size-full items-center justify-center rounded-full bg-muted text-sm text-muted-foreground",
                        )
                        .children(account.name.trim().charAt(0).toUpperCase()),
                    ),
              }),
              h.span.class("sr-only").children("Your Account"),
            ),
          popover
            .portal(h.div)
            ?.children(
              popover
                .positioner(h.div.class("isolate z-50"))
                .children(
                  popover
                    .popup(
                      h.div.class(
                        "z-50 flex w-56 origin-(--transform-origin) flex-col gap-2.5 rounded-lg bg-popover p-1 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-hidden [--popup-shift:-0.5rem] data-closed:animate-popup-out data-open:animate-popup-in",
                      ),
                    )
                    .children(
                      h.div
                        .class("px-2 py-1.5")
                        .children(
                          h.p.class("truncate text-sm font-medium").children(account.name),
                          h.p
                            .class("truncate text-xs text-muted-foreground")
                            .children(account.email),
                        ),
                      h.button
                        .attr("type", "button")
                        .class(buttonClass("ghost", "sm"), "w-full justify-start")
                        .on("click", AccountControlMessage.ClickedSignOut())
                        .children("Sign out"),
                    ),
                ),
            ),
        ),
    }),
);

/**
 * Signed out this is the sign-in button, and signed in it is the Account's picture.
 *
 * Focus goes back to it when its popup closes, if the keyboard opened it. After a mouse or a
 * finger it does not: a focused button owns Enter, and the next Enter is meant for the board.
 */
export const AccountControlNoDeps = AccountControlDef.make({
  init: () => ({ signingIn: false, signInFailed: false, openedByKeyboard: false }),
  update: {
    ClickedTrigger: ($, { byKeyboard }) => $.evolve({ openedByKeyboard: byKeyboard }),
    RequestedOpenPopup: ($) => $.emit(AccountControlEvents.ToggledPopup({ open: true })),
    // The next time it opens is a new attempt, so a failure of this one goes.
    RequestedClosePopup: ($) =>
      $.evolve({ signingIn: false, signInFailed: false }).emit(
        AccountControlEvents.ToggledPopup({ open: false }),
      ),
    ClickedContinueWithGoogle: ($) =>
      $.model.signingIn
        ? $.model
        : $.evolve({ signingIn: true, signInFailed: false }).run(SignIn.make()),
    FailedSignIn: ($) =>
      $.model.signingIn ? $.evolve({ signingIn: false, signInFailed: true }) : $.model,
    ClickedSignOut: ($) => $.run(SignOut.make()),
  },
  view: (h, model) =>
    AsyncResult.match(h.queries.account, {
      // Nobody knows who this is until the browser asks. The sign-in button's own box holds the
      // space, because signed out is the common case, and only a signed-in header moves.
      onInitial: () =>
        h.span.attr("aria-hidden", "true").class(buttonClass("skeleton")).children("Sign in"),
      onFailure: () => signInDialog(h, model),
      onSuccess: ({ value }) =>
        value === null ? signInDialog(h, model) : accountMenu(h, model, value),
    }),
});

export const AccountControl = AccountControlNoDeps.pipe(
  Component.provide([
    GetAccount.layer.pipe(Layer.provide(ApiClient.layer)),
    SignIn.layer,
    SignOut.layer,
  ]),
);
