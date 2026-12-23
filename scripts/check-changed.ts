// The one command to run before a push: format, lint, types and unused code for the whole repo,
// then only the tests that reach a changed file. CI runs everything.
//
//   pnpm check:changed          compare with the merge base of `origin/main`
//   pnpm check:changed <ref>    compare with the merge base of <ref>
import { execFileSync, spawnSync } from "node:child_process";

const git = (...args: ReadonlyArray<string>) =>
  execFileSync("git", args, { encoding: "utf8" }).trim();

const base = git("merge-base", "HEAD", process.argv[2] ?? "origin/main");
const changed = [
  ...git("diff", "--name-only", base).split("\n"),
  ...git("ls-files", "--others", "--exclude-standard").split("\n"),
];
// `astro check` is the slow step, and only these can change what it reports.
const landingAffected = changed.some((file) => /^(apps\/landing|packages)\/|^[^/]+$/.test(file));

const steps = [
  ["effect-tsgo", "vp", "check"],
  ["knip"],
  ...(landingAffected ? [["vp", "run", "--filter", "@wordlex/landing", "check"]] : []),
  ["vp", "test", "run", "--changed", base],
];

const failed = steps.filter(([command = "", ...args]) => {
  console.log(`\n> ${command} ${args.join(" ")}`);
  return spawnSync(command, args, { stdio: "inherit" }).status !== 0;
});

if (failed.length > 0) {
  console.error(`\nFailed: ${failed.map((step) => step.join(" ")).join(", ")}`);
  process.exitCode = 1;
}
