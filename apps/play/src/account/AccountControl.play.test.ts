import { expect, layer } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Component } from "effect/ui";
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing";
import { TestHost } from "effect/ui/testing";
import {
  AccountControlEvents,
  AccountControlMessage,
  AccountControlNoDeps,
  SignIn,
  SignOut,
} from "./AccountControl.ts";
import { GetAccount } from "./GetAccount.ts";

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

/** The control with an Account of the test's choosing, and nothing sent to Google. */
const control = (account: typeof GetAccount.success.Type) =>
  AccountControlNoDeps.pipe(
    Component.provide(
      Layer.mergeAll(
        GetAccount.toLayer(() => Effect.succeed(account)),
        SignIn.toLayer(() => Effect.succeed(AccountControlMessage.FailedSignIn())),
        SignOut.toLayer(() => Effect.void),
      ),
    ),
  );

layer(TestHost.layer(), { buildPerTest: true })("AccountControl", (it) => {
  it.effect("offers to sign in, and asks its page to open the dialog", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(control(null), { open: false });
      yield* play.click(button("Sign in"));
      expect(play.root.emitted).toEqual([AccountControlEvents.ToggledPopup({ open: true })]);
    }),
  );

  it.effect("says that a sign-in failed, and forgets it once the dialog closes", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(control(null), { open: true });
      yield* play.click(button(/Continue with Google/));
      yield* play
        .expect(HtmlLocator.role("alert"))
        .toHaveText("That did not go through. Try again in a moment.");
      yield* play.expect(button(/Continue with Google/)).toBeEnabled();

      yield* play.click(button("Close"));
      expect(play.root.emitted).toEqual([AccountControlEvents.ToggledPopup({ open: false })]);
      yield* play.expect(HtmlLocator.role("alert")).toBeAbsent();
    }),
  );

  it.effect("shows a signed-in Player their Account, with a way out", () =>
    Effect.gen(function* () {
      const account = { name: "Ayu Lestari", email: "ayu@wordlex.test", image: null };
      const play = yield* HtmlPlay.make(control(account), { open: true });
      yield* play.expect(button("Sign in")).toBeAbsent();
      yield* play.expect(HtmlLocator.role("dialog")).toHaveText(/Ayu Lestari.*ayu@wordlex\.test/);
      yield* play.expect(button("Sign out")).toExist();
    }),
  );
});
