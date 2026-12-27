import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

const context = new AsyncLocalStorage<string>();
export const requestId = () => context.getStore() ?? null;
export const identify: RequestHandler = (_req, res, next) => {
  const id = randomUUID();
  res.set("X-Request-Id", id);
  context.run(id, next);
};
// Never include SQL, connection strings, URL parameters or user text.
export function errorCategory(error: unknown) {
  const e = error as {
    code?: unknown;
    message?: unknown;
    cause?: { code?: unknown };
  };
  const code = e?.code ?? e?.cause?.code;
  if (typeof code === "string" && /^[A-Z0-9_]{3,32}$/.test(code)) return code;
  if (typeof e?.message === "string") {
    if (/timeout|timed out/i.test(e.message)) return "TIMEOUT";
    if (/connection terminated|connection closed/i.test(e.message))
      return "CONNECTION_LOST";
  }
  return "UNCLASSIFIED";
}
export function diagnostic(
  event: string,
  details: Record<string, string | number | boolean> = {},
) {
  console.error(
    JSON.stringify({
      at: new Date().toISOString(),
      event,
      request_id: requestId(),
      ...details,
    }),
  );
}
// Only retry this read-only readiness probe. Writes are never replayed.
export function readiness(probe: () => Promise<unknown>, now = Date.now) {
  let until = 0,
    healthy = false,
    failures = 0,
    flight: Promise<boolean> | undefined;
  async function check() {
    try {
      await probe();
      if (failures) diagnostic("database_recovered", { failures });
      failures = 0;
      healthy = true;
      until = now() + 3000;
    } catch (e) {
      failures++;
      healthy = false;
      const retry_ms = Math.min(30000, 1000 * 2 ** Math.min(failures - 1, 5));
      until = now() + retry_ms;
      if (failures === 1 || failures % 10 === 0)
        diagnostic("database_unavailable", {
          reason: errorCategory(e),
          failures,
          retry_ms,
        });
    }
    return healthy;
  }
  return async () => {
    if (now() < until) return healthy;
    flight ??= check().finally(() => {
      flight = undefined;
    });
    return flight;
  };
}
