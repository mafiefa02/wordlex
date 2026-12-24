// Checks the write path of `apps/play` with TLC, the TLA+ model checker. See SKILL.md.
//
//   node .claude/skills/verify-play-writes/check.ts             the whole check
//   node .claude/skills/verify-play-writes/check.ts --synced    after you compared model and code
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const here = import.meta.dirname;
const root = join(here, "../../..");
const SYNCED = join(here, "synced.json");

/** The code that `Play.tla` describes. */
const COVERED = [
  "apps/play/src/server/StartGame.ts",
  "apps/play/src/server/SubmitGuess.ts",
  "apps/play/src/server/Games.ts",
  "apps/play/src/server/GameTokens.ts",
  "apps/play/src/server/Players.ts",
  "apps/play/src/server/Database.ts",
  "apps/play/migrations/0000_init.sql",
  "apps/play/migrations/0005_spicy_bloodscream.sql",
  "apps/play/migrations/0009_database_rules.sql",
];

const TLC = {
  url: "https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar",
  sha256: "936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88",
};

const GUARDS = [
  "game_key_unique",
  "game_player_unique",
  "row_lock",
  "key_check",
  "word_check",
  "status_check",
  "guess_position_unique",
  "guess_key_unique",
];

const RULES = [
  "OneGamePerKey",
  "OneGamePerPlayer",
  "OneGuessPerKey",
  "WithinBudget",
  "NothingAfterTheEnd",
  "ScoredIsTrue",
  "NoCrash",
];

/** How much of the world each run covers. More than this takes minutes instead of seconds. */
const SCOPES = {
  // Four overlapping Guesses, two more than the budget has rows for, on one open Game.
  guesses: {
    requests: 4,
    browsers: ["b1"],
    startKeys: ["s1"],
    guessKeys: ["g1", "g2", "g3"],
    kinds: ["guess"],
    signIns: 0,
    opened: ["b1"],
  },
  // Any three starts and Guesses, from two browsers that can sign in and out on the way.
  mixed: {
    requests: 3,
    browsers: ["b1", "b2"],
    startKeys: ["s1", "s2"],
    guessKeys: ["g1", "g2"],
    kinds: ["start", "guess"],
    signIns: 1,
    opened: [],
  },
  // One Account's own Game, and an anonymous one in another browser.
  twoGames: {
    requests: 3,
    browsers: ["b1", "b2"],
    startKeys: ["s1"],
    guessKeys: ["g1"],
    kinds: ["start", "guess"],
    signIns: 2,
    opened: ["b1"],
  },
} as const;

type Run = {
  scope: keyof typeof SCOPES;
  rules: ReadonlyArray<string>;
  without?: ReadonlyArray<string>;
};

/** Each rule, broken by taking away what protects it. A check that cannot fail proves nothing. */
const BROKEN: ReadonlyArray<Run & { rules: readonly [string] }> = [
  { scope: "mixed", rules: ["OneGamePerKey"], without: ["game_key_unique"] },
  { scope: "mixed", rules: ["OneGamePerPlayer"], without: ["game_player_unique"] },
  { scope: "guesses", rules: ["OneGuessPerKey"], without: ["key_check", "guess_key_unique"] },
  { scope: "guesses", rules: ["WithinBudget"], without: ["status_check"] },
  { scope: "guesses", rules: ["NothingAfterTheEnd"], without: ["status_check"] },
  { scope: "guesses", rules: ["ScoredIsTrue"], without: ["word_check"] },
  { scope: "guesses", rules: ["NoCrash"], without: ["row_lock"] },
];

const set = (items: ReadonlyArray<string | number>) => `{${items.join(", ")}}`;
const strings = (items: ReadonlyArray<string>) => set(items.map((item) => `"${item}"`));

const configOf = ({ scope, rules, without = [] }: Run) => {
  const { requests, browsers, startKeys, guessKeys, kinds, signIns, opened } = SCOPES[scope];
  const interchangeable = opened.length === 0 || opened.length === browsers.length;
  return `SPECIFICATION Spec
CONSTANTS
  None = None
${[...browsers, ...startKeys, ...guessKeys].map((it) => `  ${it} = ${it}`).join("\n")}
  Requests = ${set(Array.from({ length: requests }, (_, i) => i + 1))}
  Browsers = ${set(browsers)}
  StartKeys = ${set(startKeys)}
  GuessKeys = ${set(guessKeys)}
  Budget = 2
  Kinds = ${strings(kinds)}
  MaxSignIns = ${signIns}
  Opened = ${set(opened)}
  Guards = ${strings(GUARDS.filter((guard) => !without.includes(guard)))}
${interchangeable ? "SYMMETRY Interchangeable\n" : ""}INVARIANTS ${rules.join(" ")}
CHECK_DEADLOCK FALSE
`;
};

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** Pinned and checked, and kept outside the repo so that every worktree shares it. */
const fetchTlc = async () => {
  const folder = join(homedir(), ".cache/tla2tools");
  const jar = join(folder, `${TLC.sha256}.jar`);
  if (!existsSync(jar)) {
    const response = await fetch(TLC.url);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (sha256(bytes) !== TLC.sha256) throw new Error(`${TLC.url} is not the file we pinned.`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(jar, bytes);
  }
  return jar;
};

const runTlc = async (jar: string, run: Run) => {
  const scratch = mkdtempSync(join(tmpdir(), "verify-play-writes-"));
  try {
    writeFileSync(join(scratch, "Play.tla"), readFileSync(join(here, "Play.tla")));
    writeFileSync(join(scratch, "Play.cfg"), configOf(run));
    // TLC unpacks its own modules into the temporary folder, and two runs would share one.
    const tmp = `-Djava.io.tmpdir=${scratch}`;
    const java = ["-XX:+UseParallelGC", "-Xmx1g", tmp, "-cp", jar, "tlc2.TLC"];
    const output = await new Promise<string>((resolve) => {
      execFile(
        "java",
        [...java, "-workers", "2", "-config", "Play.cfg", "Play.tla"],
        { cwd: scratch, maxBuffer: 2 ** 28 },
        (error, stdout, stderr) => resolve(stdout || stderr || (error?.message ?? "")),
      );
    });
    // TLC also prints a running count, so the total is the last one.
    const states = [...output.matchAll(/([\d,]+) distinct states found/g)].at(-1)?.[1];
    return {
      output,
      states,
      passed: output.includes("No error has been found"),
      broken: /Invariant (\w+) is violated/.exec(output)?.[1],
    };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
};

const hashes = () =>
  Object.fromEntries(COVERED.map((file) => [file, sha256(readFileSync(join(root, file)))]));

if (process.argv.includes("--synced")) {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
  const synced = { commit: commit.trim(), files: hashes() };
  writeFileSync(SYNCED, `${JSON.stringify(synced, null, 2)}\n`);
  console.log("Recorded that Play.tla describes the code as it is now.");
  process.exit();
}

const jar = await fetchTlc();
let failed = false;
const report = (ok: boolean, line: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${line}`);
  failed ||= !ok;
};

console.log("The code that the model describes:");
const synced: { files: Record<string, string> } = JSON.parse(readFileSync(SYNCED, "utf8"));
const now = hashes();
const changed = COVERED.filter((file) => synced.files[file] !== now[file]);
report(changed.length === 0, changed.length === 0 ? "unchanged" : `changed: ${changed.join(", ")}`);
if (changed.length > 0) {
  console.log("     The results below are about the old code until you compare it with Play.tla.");
}
console.log("\nThe rule, with every protection in place:");
const whole: ReadonlyArray<Run> = [
  { scope: "guesses", rules: RULES },
  { scope: "mixed", rules: RULES },
];
const results = await Promise.all(whole.map((run) => runTlc(jar, run)));
for (const [i, { scope }] of whole.entries()) {
  const { passed, broken, states, output } = results[i]!;
  report(passed, `${scope}: ${passed ? `${states} states` : (broken ?? "TLC did not finish")}`);
  if (!passed) console.log(output);
}

// The slowest one, so it runs beside the next block. Never more than two JVMs of 1 GB at once.
const known = runTlc(jar, { scope: "twoGames", rules: ["OneGuessPerKeyInAnyGame"] });

console.log("\nEach part of it, with its protection removed. TLC must find the break:");
for (const run of BROKEN) {
  // oxlint-disable-next-line no-await-in-loop
  const { broken } = await runTlc(jar, run);
  report(broken === run.rules[0], `${run.rules[0]} breaks without ${run.without?.join(" and ")}`);
}

console.log("\nKnown and accepted (SKILL.md):");
report(
  (await known).broken === "OneGuessPerKeyInAnyGame",
  "one Guess key can be spent once in each of two Games",
);

if (failed) process.exitCode = 1;
