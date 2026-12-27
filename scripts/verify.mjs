import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
if (existsSync(".env.test")) process.loadEnvFile(".env.test");
function testDatabase() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const result = spawnSync(
    "docker",
    ["compose", "--profile", "test", "port", "testdb", "5432"],
    { encoding: "utf8" },
  );
  const port = result.stdout?.trim().match(/^127\.0\.0\.1:(\d+)$/)?.[1];
  if (!port)
    throw Error(
      "Start Docker Compose testdb or set TEST_DATABASE_URL to a dedicated local database.",
    );
  const url = new URL("postgresql://postgres@127.0.0.1:" + port + "/postgres");
  url.password = process.env.TEST_DB_PASSWORD || "local-tests-only";
  return url.href;
}
const uri = testDatabase();
if (!["localhost", "127.0.0.1"].includes(new URL(uri).hostname))
  throw Error("Use a separate local test database");
const port = Number(process.env.TEST_PORT || 4182);
const env = {
  ...process.env,
  PORT: String(port),
  HOST: "127.0.0.1",
  BASE_URL: "http://127.0.0.1:" + port,
  NODE_ENV: "test",
  TRUST_PROXY: "0",
  PUBLIC_ORIGIN: "",
  DATABASE_URL: uri,
  TEST_CLOCK: "2026-12-25T08:30:00Z",
  SIM_SPEED: "1",
  LLM_API_KEY: "",
  GROQ_API_KEY: "",
  GEMINI_API_KEY: "",
  OPENROUTER_API_KEY: "",
  LIVE_WEATHER: "false",
  WEATHER_HINT: "",
};
const options = { env, stdio: "inherit" };
function run(...args) {
  const r = spawnSync(process.execPath, ["--import", "tsx", ...args], options);
  if (r.status !== 0) throw Error(args.join(" ") + " failed");
}
run(
  "--test",
  "tests/unit/agent.test.ts",
  "tests/unit/commerce.test.ts",
  "tests/unit/restrictions.test.ts",
);
run("src/database/seed.ts");
function runServer(clock, port, checks) {
  env.PORT = String(port);
  env.BASE_URL = "http://127.0.0.1:" + port;
  env.TEST_CLOCK = clock;
  return start(checks);
}
async function start(checks) {
  const server = spawn(
    process.execPath,
    ["--import", "tsx", "src/server.ts"],
    options,
  );
  try {
    for (let attempt = 0; ; attempt++) {
      await pause(250);
      if (server.exitCode !== null || attempt > 60)
        throw Error("Test server did not start");
      if (
        await fetch(env.BASE_URL + "/health").then(
          (r) => r.ok,
          () => false,
        )
      )
        break;
    }
    checks();
  } finally {
    server.kill();
  }
}
await runServer("2026-12-25T14:30:00Z", port + 1, () => {
  run("evals/safety-eval.ts");
  run("--test", "tests/integration/conversation.test.ts");
});
await runServer("2026-12-25T08:30:00Z", port, () => {
  run(
    "--test",
    "tests/integration/integration.test.ts",
    "tests/e2e/browser.test.ts",
  );
  run("evals/eval.ts");
});
