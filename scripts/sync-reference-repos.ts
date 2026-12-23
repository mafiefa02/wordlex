// Clones the Effect source at the installed version into `.repos/effect`, for reading. It is
// gitignored: the clone is too large to vendor, and any worktree can make its own.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

const REPOSITORY = "https://github.com/Effect-TS/effect.git";
const root = join(import.meta.dirname, "..");
const target = join(root, ".repos/effect");

const git = (...args: ReadonlyArray<string>) =>
  execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

const { version }: { version: string } = JSON.parse(
  readFileSync(join(root, "apps/play/node_modules/effect/package.json"), "utf8"),
);
const tag = `effect@${version}`;

if (
  existsSync(target) &&
  git("-C", target, "tag", "--points-at", "HEAD").split("\n").includes(tag)
) {
  console.log(`.repos/effect is already at ${tag}.`);
} else {
  // Cloned beside the target, so a clone that fails leaves the old copy in place.
  const fresh = `${target}.new`;
  mkdirSync(join(root, ".repos"), { recursive: true });
  rmSync(fresh, { recursive: true, force: true });
  git(
    "-c",
    "advice.detachedHead=false",
    "clone",
    "--quiet",
    "--depth=1",
    `--branch=${tag}`,
    REPOSITORY,
    fresh,
  );
  rmSync(target, { recursive: true, force: true });
  renameSync(fresh, target);
  console.log(`Cloned .repos/effect at ${tag}.`);
}
