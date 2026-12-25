import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
if (existsSync(".env.test")) process.loadEnvFile(".env.test");
const uri =
  process.env.TEST_DATABASE_URL ||
  process.env.DATABASE_URL ||
  "postgresql://postgres:local-tests-only@127.0.0.1:55440/postgres";
if (!["localhost", "127.0.0.1"].includes(new URL(uri).hostname))
  throw Error("Use a separate local test database");
const port = Number(process.env.TEST_PORT || 4182);
const env = {
  ...process.env,
  PORT: String(port),
  HOST: "127.0.0.1",
  BASE_URL: "http://127.0.0.1:" + port,
  NODE_ENV: "test",
  DATABASE_URL: uri,
  TEST_CLOCK: "2026-12-25T08:30:00Z",
  SIM_SPEED: "1",
  LLM_API_KEY: "",
};
const options = { env, stdio: "inherit" };
function run(...args) {
  const r = spawnSync(process.execPath, ["--import", "tsx", ...args], options);
  if (r.status !== 0) throw Error(args.join(" ") + " failed");
}
run("--test", "agent.test.ts", "commerce.test.ts");
run("seed.ts");
const server = spawn(
  process.execPath,
  ["--import", "tsx", "server.ts"],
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
  run("--test", "integration.test.ts", "browser.test.ts");
  run("eval.ts");
} finally {
  server.kill();
}
