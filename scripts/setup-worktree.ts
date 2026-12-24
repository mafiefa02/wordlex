// Makes a fresh checkout ready to work in. T3 Code runs it on every new worktree (`t3.json`).
// Only Node built-ins here: nothing is installed yet.
import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const run = (command: string, ...args: ReadonlyArray<string>) =>
  execFileSync(command, args, { cwd: root, stdio: ["ignore", "inherit", "inherit"] });

// pnpm switches itself to the version `package.json` pins, and installs the pinned Node with it.
run("pnpm", "install", "--frozen-lockfile");

const variables = (file: string) =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => /^\w+=/.test(line))
    .map((line) => ({ name: line.slice(0, line.indexOf("=")), line }));

for (const app of ["apps/landing", "apps/play"]) {
  const example = join(root, app, ".env.example");
  const env = join(root, app, ".env");
  if (!existsSync(env)) {
    copyFileSync(example, env);
    console.log(`Created ${app}/.env from the example.`);
    continue;
  }
  // T3 Code copies `.env` from the main checkout, which can predate a new variable.
  const present = new Set(variables(env).map(({ name }) => name));
  const missing = variables(example).filter(({ name }) => !present.has(name));
  if (missing.length === 0) continue;
  appendFileSync(env, `\n${missing.map(({ line }) => line).join("\n")}\n`);
  console.log(`Added to ${app}/.env: ${missing.map(({ name }) => name).join(", ")}.`);
}

run("node", "scripts/sync-reference-repos.ts");
