// The play app as Players get it: the production build, over a database of its own that is thrown
// away. SKILL.md says when to use each command.
import { type ExecFileSyncOptions, execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const root = join(import.meta.dirname, "../../..");
const play = join(root, "apps/play");
const state = join(tmpdir(), "wordlex-verify-play");
const envFile = join(state, "env.json");
const pidFile = join(state, "server.pid");
const logFile = join(state, "server.log");
const container = "wordlex-verify-play-db";
const url = "http://localhost:3001";

const run = (command: string, args: ReadonlyArray<string>, options: ExecFileSyncOptions = {}) =>
  String(execFileSync(command, args, { cwd: play, stdio: ["ignore", "pipe", "pipe"], ...options }));

const sql = (statement: string) =>
  run("docker", ["exec", container, "psql", "-U", "postgres", "-qAtc", statement]).trim();

const succeeds = (check: () => unknown) => {
  try {
    check();
    return true;
  } catch {
    return false;
  }
};

const secret = () => randomBytes(32).toString("base64url");

/** What the server reads. It never comes from `.env`, so no real database can be named here. */
const environment = () => {
  if (!existsSync(envFile)) throw new Error("Nothing is up. Run `up` first.");
  const saved: Record<string, string> = JSON.parse(readFileSync(envFile, "utf8"));
  return { ...process.env, ...saved };
};

const pid = () => (existsSync(pidFile) ? Number(readFileSync(pidFile, "utf8")) : undefined);
const isRunning = () => {
  const serverPid = pid();
  return serverPid !== undefined && succeeds(() => process.kill(serverPid, 0));
};
const answers = (path: string) =>
  fetch(url + path).then(
    (response) => response,
    () => undefined,
  );

async function start() {
  if (isRunning()) return;
  if (await answers("/"))
    throw new Error("Port 3001 is taken by a server this script did not start.");
  const log = openSync(logFile, "a");
  const server = spawn("node", ["scripts/start.ts"], {
    cwd: play,
    detached: true,
    env: { ...environment(), NODE_ENV: "production" },
    stdio: ["ignore", log, log],
  });
  server.unref();
  writeFileSync(pidFile, String(server.pid));
  for (let tries = 0; tries < 50; tries++) {
    // oxlint-disable-next-line no-await-in-loop -- waits for the server
    if ((await answers("/api/health"))?.ok) return;
    // oxlint-disable-next-line no-await-in-loop -- waits for the server
    await sleep(200);
  }
  throw new Error(`The server did not start. Read ${logFile}.`);
}

function stop() {
  const serverPid = pid();
  if (serverPid !== undefined && isRunning()) process.kill(serverPid);
  rmSync(pidFile, { force: true });
}

async function up() {
  if (await answers("/")) throw new Error("Port 3001 is taken. Stop what runs there first.");
  mkdirSync(state, { recursive: true });
  const database = "postgresql://postgres:postgres@localhost:5440/postgres";
  writeFileSync(
    envFile,
    JSON.stringify({
      BETTER_AUTH_URL: url,
      DATABASE_URL: database,
      DIRECT_URL: database,
      COOKIE_SECRET: secret(),
      BETTER_AUTH_SECRET: secret(),
      GOOGLE_CLIENT_ID: "verify-play",
      GOOGLE_CLIENT_SECRET: "verify-play",
      VITE_SITE_URL: "http://localhost:3000",
    }),
  );
  const image = /image: (supabase\/postgres:\S+)/.exec(
    readFileSync(join(root, "docker-compose.yml"), "utf8"),
  )?.[1];
  if (image === undefined) throw new Error("docker-compose.yml names no supabase/postgres image.");
  run("docker", ["rm", "-f", container]);
  run("docker", [
    "run",
    "-d",
    "--name",
    container,
    "-p",
    "5440:5432",
    "-e",
    "POSTGRES_PASSWORD=postgres",
    "-e",
    "POSTGRES_DB=postgres",
    "--tmpfs",
    "/var/lib/postgresql/data",
    image,
  ]);
  // The image restarts Postgres after its own setup, so one answer is not enough.
  for (let steady = 0, tries = 0; steady < 3; tries++) {
    if (tries > 120) throw new Error("The database did not start.");
    steady = succeeds(() => sql("select 1")) ? steady + 1 : 0;
    // oxlint-disable-next-line no-await-in-loop -- waits for the database
    await sleep(500);
  }
  const env = environment();
  run("node", ["scripts/migrate.ts"], { env });
  run("node", ["scripts/seed-words.ts"], { env });
  run("pnpm", ["exec", "vp", "build"], { env });
  await start();
}

async function doctor() {
  const page = await answers("/").then((response) => response?.text() ?? "");
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(page)?.[1];
  const checks = {
    "the server is the one `up` started": isRunning(),
    "the database answers": succeeds(() => sql("select 1")),
    "the API answers": (await answers("/api/health"))?.ok === true,
    "the page names a script that exists":
      script !== undefined && existsSync(join(play, "dist/client", script)),
  };
  for (const [check, ok] of Object.entries(checks)) console.log(`${ok ? "ok  " : "FAIL"} ${check}`);
  process.exitCode = Object.values(checks).every(Boolean) ? 0 : 1;
}

/** A Daily is issued on its first read, so every Track is read before the Answers are. */
async function words() {
  const tracks = ["en", "id", "su", "jv", "af"].flatMap((language) =>
    [5, 6, 7].map((length) => `/api/daily/${language}/${length}`),
  );
  await Promise.all(tracks.map(answers));
  console.log("Answers today, then six other words of the Track:");
  console.log(
    sql(`
      select d.language, d.length, d.word, '|', (
        select string_agg(word, ' ') from (
          select word from word w
          where w.language = d.language and w.length = d.length and in_answer_pool
            and w.word <> d.word
          order by md5(word) limit 6
        ) other
      )
      from daily d where d.day = wordlex_day() order by 1, 2
    `).replaceAll("|", " "),
  );
}

const session = () =>
  console.log(
    run("node", ["scripts/dev-session.ts", process.argv[3] ?? ""], { env: environment() }).trim(),
  );

function reset() {
  sql("truncate game, guess, unknown_word_attempt cascade");
}

function down() {
  stop();
  run("docker", ["rm", "-f", container]);
  rmSync(state, { recursive: true, force: true });
}

const commands = { up, doctor, words, session, reset, start, stop, down };
const name = process.argv[2] ?? "";
const command = Object.entries(commands).find(([known]) => known === name)?.[1];
if (command === undefined) {
  console.error(`Give one of: ${Object.keys(commands).join(", ")}`);
  process.exitCode = 1;
} else {
  await command();
}
