import { requestId, diagnostic, errorCategory } from "../shared/diagnostics.ts";
import pg from "pg";
import { readFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { catalog, execute, schemas, type Actor } from "../commerce/commerce.ts";
import { ZodError } from "zod";
if (!process.env.DATABASE_URL) throw Error("Set DATABASE_URL");
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 16,
  connectionTimeoutMillis: 8000,
  statement_timeout: 15000,
  query_timeout: 18000,
  idleTimeoutMillis: 30000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
});
pool.on("error", (e) => diagnostic("pool_error", { reason: errorCategory(e) }));
export async function transaction<T>(fn: (c: pg.PoolClient) => Promise<T>) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function seed() {
  await transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(763409)");
    await c.query(
      readFileSync(new URL("./schema.sql", import.meta.url), "utf8"),
    );
    await c.query(
      `INSERT INTO twiggy.catalog AS old SELECT x->>'id',x FROM jsonb_array_elements($1::jsonb) x ON CONFLICT(id) DO UPDATE SET item=excluded.item WHERE old.item IS DISTINCT FROM excluded.item`,
      [JSON.stringify([...catalog.restaurants, ...catalog.dishes])],
    );
    await c.query(
      "DELETE FROM twiggy.accounts WHERE is_eval AND created_at < now()-interval '8 days'",
    );
    await c.query("DELETE FROM twiggy.tokens WHERE expires_at<now()");
    await c.query("DELETE FROM twiggy.group_links WHERE expires_at<now()");
    await c.query("DELETE FROM twiggy.chat_locks WHERE locked_until<now()");
    await c.query("DELETE FROM twiggy.rate_limits WHERE reset_at<now()");
  });
}
export async function cleanup() {
  await pool.query(
    "DELETE FROM twiggy.accounts WHERE is_eval AND created_at < now()-interval '8 days'",
  );
  await pool.query("DELETE FROM twiggy.tokens WHERE expires_at<now()");
  await pool.query("DELETE FROM twiggy.group_links WHERE expires_at<now()");
  await pool.query("DELETE FROM twiggy.chat_locks WHERE locked_until<now()");
  await pool.query("DELETE FROM twiggy.rate_limits WHERE reset_at<now()");
}
export async function acquireChatLock(uid: string, seconds = 60) {
  const { rowCount } = await pool.query(
    `INSERT INTO twiggy.chat_locks(owner,locked_until) VALUES($1,now()+$2*interval '1 second')
     ON CONFLICT(owner) DO UPDATE SET locked_until=excluded.locked_until
     WHERE twiggy.chat_locks.locked_until<=now()`,
    [uid, seconds],
  );
  return Boolean(rowCount);
}
export async function releaseChatLock(uid: string) {
  await pool
    .query("DELETE FROM twiggy.chat_locks WHERE owner=$1", [uid])
    .catch(() => {});
}
export async function isChatLocked(uid: string) {
  const { rowCount } = await pool.query(
    "SELECT 1 FROM twiggy.chat_locks WHERE owner=$1 AND locked_until>now()",
    [uid],
  );
  return Boolean(rowCount);
}
export function pgRateLimitStore(prefix: string, windowMs: number) {
  return {
    async increment(key: string) {
      const bucket = prefix + ":" + key;
      const {
        rows: [row],
      } = await pool.query(
        `INSERT INTO twiggy.rate_limits(bucket,hits,reset_at)
         VALUES($1,1,now()+$2*interval '1 millisecond')
         ON CONFLICT(bucket) DO UPDATE SET
           hits = CASE WHEN twiggy.rate_limits.reset_at <= now() THEN 1 ELSE twiggy.rate_limits.hits + 1 END,
           reset_at = CASE WHEN twiggy.rate_limits.reset_at <= now() THEN now()+$2*interval '1 millisecond' ELSE twiggy.rate_limits.reset_at END
         RETURNING hits,reset_at`,
        [bucket, windowMs],
      );
      return { totalHits: Number(row.hits), resetTime: new Date(row.reset_at) };
    },
    async decrement(key: string) {
      await pool
        .query(
          "UPDATE twiggy.rate_limits SET hits=GREATEST(0,hits-1) WHERE bucket=$1",
          [prefix + ":" + key],
        )
        .catch(() => {});
    },
    async resetKey(key: string) {
      await pool
        .query("DELETE FROM twiggy.rate_limits WHERE bucket=$1", [
          prefix + ":" + key,
        ])
        .catch(() => {});
    },
  };
}
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export async function issue(
  c: pg.PoolClient | pg.Pool,
  uid: string,
  kind: string,
  seconds: number,
) {
  const token = randomBytes(32).toString("base64url");
  const { rows } = await c.query(
    "INSERT INTO twiggy.tokens(owner,digest,kind,expires_at) VALUES ($1,$2,$3,now()+$4*interval '1 second') RETURNING id,expires_at",
    [uid, digest(token), kind, seconds],
  );
  return { ...rows[0], token };
}
export const fail = (code: string, message: string, status = 400) =>
  Object.assign(Error(message), { code, status });
export function problem(e: any) {
  if (e instanceof ZodError)
    return {
      code: "INVALID_INPUT",
      message: e.issues
        .map((i) => i.path.join(".") + " " + i.message)
        .join(", ")
        .slice(0, 400),
      hint: "Check the supplied fields.",
    };
  if (e?.code === "23505")
    return {
      code: "CONFLICT",
      message: "This record already exists.",
      hint: "Refresh and retry.",
    };
  if (
    e instanceof Error &&
    ("hint" in e || "status" in e) &&
    /^[A-Z_]+$/.test((e as any).code)
  )
    return {
      code: (e as any).code,
      message: e.message,
      hint: (e as any).hint || "Check your request.",
    };
  return {
    code: "INTERNAL_ERROR",
    message: "Unable to complete the request.",
    hint: "Refresh your cart and orders before retrying.",
  };
}
const fixed =
  process.env.NODE_ENV === "test" && process.env.TEST_CLOCK
    ? Date.parse(process.env.TEST_CLOCK)
    : 0;
export const clock = () => fixed || Date.now();
export async function service(
  uid: string,
  name: string,
  input: any,
  actor?: Actor,
) {
  const start = Date.now();
  try {
    return await transaction(async (c) => {
      const args = schemas[name].parse(input);
      const write = [
        "add_to_cart",
        "preview_order",
        "place_order",
        "cancel_order",
      ].includes(name);
      const {
        rows: [{ state }],
      } = await c.query(
        "SELECT state FROM twiggy.accounts WHERE id=$1" +
          (write ? " FOR UPDATE" : ""),
        [uid],
      );
      const out: any = execute(state, name, args, clock(), actor);
      if (write) {
        if (name === "place_order") {
          await c.query(
            "INSERT INTO twiggy.orders(id,owner,confirmation_id,snapshot) VALUES ($1,$2,$3,$4)",
            [out.order_id, uid, (args as any).confirmation_id, out],
          );
          // The cart and all invitations to it end in the checkout transaction.
          await c.query("DELETE FROM twiggy.group_links WHERE owner=$1", [uid]);
        }
        if (name === "cancel_order")
          await c.query(
            "UPDATE twiggy.orders SET snapshot=$3 WHERE owner=$1 AND id=$2",
            [uid, out.order_id, out],
          );
        await c.query("UPDATE twiggy.accounts SET state=$2 WHERE id=$1", [
          uid,
          state,
        ]);
      }
      await c.query(
        "INSERT INTO twiggy.audit_log(owner,tool,outcome,latency_ms,request_id) VALUES($1,$2,'OK',$3,$4)",
        [uid, name, Date.now() - start, requestId()],
      );
      return out;
    });
  } catch (e) {
    const p = problem(e);
    if (p.code === "INTERNAL_ERROR")
      diagnostic("tool_failed", { tool: name, reason: errorCategory(e) });
    await pool
      .query(
        "INSERT INTO twiggy.audit_log(owner,tool,outcome,latency_ms,request_id) VALUES($1,$2,$3,$4,$5)",
        [uid, name, p.code, Date.now() - start, requestId()],
      )
      .catch((err) =>
        diagnostic("audit_unavailable", { reason: errorCategory(err) }),
      );
    throw e;
  }
}
