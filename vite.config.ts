import { strict } from "@effect/tsgo/oxlint-presets";
import { defineConfig } from "vite-plus";

const GENERATED = [".repos/**", "**/dist/**", "**/.astro/**", "**/.vercel/**", "pnpm-lock.yaml"];

/** Effect rules that `strict` leaves off. The game needs a testable clock, ids and network. */
const EFFECT_SERVICES_OVER_GLOBALS = {
  "effecttsgo/any-unknown-in-error-context": "error",
  "effecttsgo/crypto-random-uuid": "error",
  "effecttsgo/crypto-random-uuid-in-effect": "error",
  "effecttsgo/extends-native-error": "error",
  "effecttsgo/global-console": "error",
  "effecttsgo/global-console-in-effect": "error",
  "effecttsgo/global-date": "error",
  "effecttsgo/global-date-in-effect": "error",
  "effecttsgo/global-fetch": "error",
  "effecttsgo/global-fetch-in-effect": "error",
  "effecttsgo/global-random": "error",
  "effecttsgo/global-random-in-effect": "error",
  "effecttsgo/global-timers": "error",
  "effecttsgo/global-timers-in-effect": "error",
  "effecttsgo/instance-of-schema": "error",
  "effecttsgo/node-builtin-import": "error",
  "effecttsgo/prefer-schema-tagged-error": "error",
  "effecttsgo/process-env": "error",
  "effecttsgo/process-env-in-effect": "error",
  "effecttsgo/promise-all-in-effect": "error",
  "effecttsgo/promise-race-in-effect": "error",
  "effecttsgo/unsafe-effect-type-assertion": "error",
} as const;

export default defineConfig({
  test: {
    include: ["{apps,packages}/*/src/**/*.test.ts"],
    allowOnly: !process.env.CI,
  },
  staged: {
    // In order, so lint reads the formatted file.
    "*": [
      "vp fmt --no-error-on-unmatched-pattern",
      "effect-tsgo vp lint --no-error-on-unmatched-pattern",
    ],
  },
  fmt: {
    // Prose keeps its hand-made line breaks.
    ignorePatterns: [...GENERATED, "**/*.md"],
    sortTailwindcss: { stylesheet: "./packages/ui/src/styles/globals.css" },
  },
  lint: {
    // `effecttsgo` rules exist only in the Effect build of Oxlint, so lint runs through `effect-tsgo vp`.
    extends: [strict],
    ignorePatterns: GENERATED,
    plugins: ["typescript", "unicorn", "oxc"],
    // A rule is an error or it is off: warnings fail nothing, so nobody fixes them.
    categories: { correctness: "error", suspicious: "error", perf: "error" },
    options: { typeAware: true, typeCheck: true, reportUnusedDisableDirectives: "error" },
    rules: {
      // Effect UI is experimental and `effect/http` is unstable. This app is built on both.
      "effecttsgo/experimental-api-usage": "off",
      "effecttsgo/unstable-api-usage": "off",
      // Asks for a brand type argument on every Schema class.
      "effecttsgo/schema-class-missing-brand": "off",
      // Words are `a-z` only, and default sort order is the one the word lists want.
      "typescript/no-misused-spread": "off",
      "typescript/require-array-sort-compare": "off",
    },
    overrides: [
      { files: ["apps/play/src/**"], rules: EFFECT_SERVICES_OVER_GLOBALS },
      {
        // The Dictionary and the Answer Pool live under `src/server` (ADR 0003).
        files: ["apps/play/src/**"],
        excludeFiles: ["apps/play/src/server/**", "apps/play/src/entry.server.ts"],
        rules: {
          "eslint/no-restricted-imports": [
            "error",
            {
              patterns: [
                {
                  group: ["#server/*", "**/server/*"],
                  message: "Browser code must not import server code: it would ship to the Player.",
                },
              ],
            },
          ],
        },
      },
    ],
  },
});
