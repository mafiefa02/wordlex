import { Config, Schema } from "effect";

/**
 * Where Players reach this app. It is the one Origin allowed to write (ADR 0022), the base of
 * Google's redirect, and what decides whether cookies are `Secure`.
 */
export const AppUrl = Config.URL("BETTER_AUTH_URL");

/** A signing secret. The length is checked here so that a blank one stops the server. */
export const secret = (name: string) =>
  Config.schema(Schema.Redacted(Schema.String.check(Schema.isMinLength(32))), name);
