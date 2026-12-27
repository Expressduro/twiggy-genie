import { speak, transcribe, canTranscribe } from "./services/voice.ts";
import {
  diagnostic,
  identify,
  errorCategory,
  readiness,
  requestId,
} from "./shared/diagnostics.ts";
import { weatherFor } from "./agent/providers.ts";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { parseCookie } from "cookie";
import { hash, verify, Algorithm } from "@node-rs/argon2";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import {
  pool,
  transaction,
  service,
  digest,
  issue,
  fail,
  problem,
  clock,
  cleanup,
  acquireChatLock,
  releaseChatLock,
  isChatLocked,
  pgRateLimitStore,
} from "./database/db.ts";
import {
  makeProfile,
  execute,
  groupAddItem,
  decideReview,
  stricterDiet,
} from "./commerce/commerce.ts";
import { handle, connect, caller } from "./mcp/mcp.ts";
import { turn, isApproval } from "./agent/agent.ts";

const app = express(),
  port = Number(process.env.PORT || 4180);
const local = "http://127.0.0.1:" + port,
  production = process.env.NODE_ENV === "production";
const origins = production
  ? [process.env.PUBLIC_ORIGIN]
  : [local, "http://localhost:" + port, process.env.PUBLIC_ORIGIN].filter(
      Boolean,
    );
if (production) {
  const origin = process.env.PUBLIC_ORIGIN;
  if (
    !origin ||
    !URL.canParse(origin) ||
    new URL(origin).protocol !== "https:" ||
    new URL(origin).origin !== origin
  )
    throw Error(
      "PUBLIC_ORIGIN must be one canonical HTTPS origin with no path, credentials or trailing slash",
    );
  if (process.env.TEST_CLOCK) throw Error("Remove TEST_CLOCK from production");
}
const cookie = production ? "__Host-twiggy" : "twiggy";
const sharedLimits = production || process.env.SHARED_RATE_LIMIT === "true";
let limiterSeq = 0;
const limiter = (limit: number, byUser = false) => {
  const id = "rl" + ++limiterSeq;
  return rateLimit({
    windowMs: 60000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    ...(sharedLimits ? { store: pgRateLimitStore(id, 60000) } : {}),
    ...(byUser
      ? {
          keyGenerator: (_req: express.Request, res: express.Response) =>
            res.locals.uid,
        }
      : {}),
    message: { code: "RATE_LIMIT", message: "Please wait a minute and retry." },
  });
};
const test = process.env.NODE_ENV === "test";
// Forwarded addresses are only authoritative behind a known proxy chain.
const hops = process.env.TRUST_PROXY ?? "0";
if (!/^[0-9]$/.test(hops))
  throw Error("TRUST_PROXY must be the number of trusted proxy hops (0-9)");
if (Number(hops) > 0) app.set("trust proxy", Number(hops));
app.enable("strict routing");
app.enable("case sensitive routing");
app.disable("x-powered-by");
app.use(
  helmet({
    strictTransportSecurity: production ? undefined : false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        mediaSrc: ["'self'", "blob:"],
        imgSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: production ? [] : null,
      },
    },
  }),
);
app.use(express.static("public", { dotfiles: "deny" }));
app.use(identify);
app.get("/live", (_req, res) => {
  res.set("Cache-Control", "no-store").json({ ok: true });
});
const probe = {
  text: "select 1 from twiggy.accounts limit 1",
  query_timeout: 4000,
};
const isReady = readiness(() => pool.query(probe));
app.get("/health", limiter(test ? 2000 : 120), async (_req, res) => {
  const ok = await isReady();
  res
    .set("Cache-Control", "no-store")
    .status(ok ? 200 : 503)
    .json({ ok });
});
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.headers.origin && !origins.includes(req.headers.origin))
    throw fail("FORBIDDEN", "Origin rejected.", 403);
  if (
    req.headers["sec-fetch-site"] === "cross-site" &&
    !req.headers.authorization
  )
    throw fail("FORBIDDEN", "Cross-site request rejected.", 403);
  next();
});
app.use(limiter(test ? 20000 : 700));
app.use(express.json({ limit: "16kb" }));
app.use((req, _res, next) => {
  if (
    ["POST", "PUT"].includes(req.method) &&
    req.path != "/mcp" &&
    req.path !== "/api/voice/transcribe" &&
    !req.is("application/json")
  )
    throw fail("INVALID_INPUT", "Use application/json.", 415);
  next();
});
const authLimit = limiter(test ? 500 : 12);
const evalLimit = limiter(test ? 500 : 120);
const groupLimit = limiter(test ? 500 : 60);
const credentials = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(10).max(128),
});
const opts = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};
const dummy = await hash("timing-padding", opts);
app.post(
  ["/api/signup", "/api/login", "/api/eval/token"],
  (req, res, next) =>
    (req.path.endsWith("token") ? evalLimit : authLimit)(req, res, next),
  async (req, res) => {
    const evaluation = req.path.endsWith("token"),
      login = req.path.endsWith("login");
    let uid: string;
    if (login) {
      const { email, password } = credentials.parse(req.body);
      const {
        rows: [user],
      } = await pool.query(
        "SELECT id,password_hash FROM twiggy.accounts WHERE email=$1",
        [email],
      );
      if (!(await verify(user?.password_hash ?? dummy, password)) || !user)
        throw fail("UNAUTHORIZED", "Invalid credentials.", 401);
      uid = user.id;
    } else {
      const { email, password, ...fields } = z
        .record(z.string(), z.unknown())
        .parse(req.body);
      const creds = evaluation ? null : credentials.parse({ email, password });
      const profile = makeProfile(
        evaluation
          ? z
              .strictObject({
                city: z.string(),
                diet: z.string(),
                allergens: z.array(z.string()).default([]),
                budget: z.number().nullable().optional(),
              })
              .parse(req.body)
          : fields,
      );
      const { rows } = await pool.query(
        "INSERT INTO twiggy.accounts(email,password_hash,is_eval,state) VALUES($1,$2,$3,$4) RETURNING id",
        [
          creds?.email,
          creds ? await hash(creds.password, opts) : null,
          evaluation,
          { profile },
        ],
      );
      uid = rows[0].id;
    }
    const { token } = await issue(
      pool,
      uid,
      evaluation ? "eval" : "session",
      604800,
    );
    if (evaluation) {
      res.json({ token });
      return;
    }
    res.cookie(cookie, token, {
      httpOnly: true,
      sameSite: "strict",
      secure: production,
      maxAge: 604800000,
      path: "/",
    });
    res.json({ ok: true });
  },
);
// Expiring guest group-order endpoints: guests can only view sanitized group menu/cart and add items.
const groupTokenParam = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);
app.get("/api/group/:token", groupLimit, async (req, res) => {
  const token = groupTokenParam.safeParse(req.params.token);
  if (!token.success) throw fail("NOT_FOUND", "Group link not found.", 404);
  const {
    rows: [link],
  } = await pool.query(
    "SELECT g.owner,g.expires_at,a.state FROM twiggy.group_links g JOIN twiggy.accounts a ON a.id=g.owner WHERE g.digest=$1 AND g.expires_at>now()",
    [digest(token.data)],
  );
  if (!link) throw fail("NOT_FOUND", "Group link expired or not found.", 404);
  const p = link.state.profile;
  const c = link.state.cart ?? {
    items: [],
    version: 0,
    exclude_allergens: [],
  };
  const effDiet = stricterDiet(p.diet, c.strict_diet);
  const effAllergens = Array.from(
    new Set([...(p.allergens ?? []), ...(c.exclude_allergens ?? [])]),
  );
  const summary = execute(link.state, "view_cart", {}, clock());
  const search = summary.restaurant_id
    ? {
        restaurants: [
          {
            ...execute(
              { profile: { ...p, diet: effDiet, allergens: effAllergens } },
              "get_menu",
              {
                restaurant_id: summary.restaurant_id,
                include_blocked: false,
                exclude_allergens: effAllergens,
              },
              clock(),
            ).restaurant,
            dishes: execute(
              { profile: { ...p, diet: effDiet, allergens: effAllergens } },
              "get_menu",
              {
                restaurant_id: summary.restaurant_id,
                include_blocked: false,
                exclude_allergens: effAllergens,
              },
              clock(),
            ).dishes,
          },
        ],
      }
    : execute(
        { profile: { ...p, diet: effDiet, allergens: effAllergens } },
        "search_restaurants",
        {
          open_now: true,
          limit: 12,
          exclude_allergens: effAllergens,
        },
        clock(),
      );
  res.json({
    city: p.city,
    expires_at: link.expires_at,
    effective_diet: effDiet,
    exclude_allergens: effAllergens,
    restaurant_id: summary.restaurant_id,
    restaurant_name: summary.restaurant_name,
    items: summary.items,
    total: summary.total,
    restaurants: search.restaurants,
  });
});
app.post("/api/group/:token/items", groupLimit, async (req, res) => {
  const token = groupTokenParam.safeParse(req.params.token);
  if (!token.success) throw fail("NOT_FOUND", "Group link not found.", 404);
  const result = await transaction(async (c) => {
    const {
      rows: [link],
    } = await c.query(
      "SELECT owner,expires_at FROM twiggy.group_links WHERE digest=$1 AND expires_at>now()",
      [digest(token.data)],
    );
    if (!link) throw fail("NOT_FOUND", "Group link expired or not found.", 404);
    const {
      rows: [owner],
    } = await c.query(
      "SELECT state FROM twiggy.accounts WHERE id=$1 FOR UPDATE",
      [link.owner],
    );
    // The invitation may expire or be retired while waiting for the cart.
    // Always lock the account before locking any invitation.
    if (
      !owner ||
      !(
        await c.query(
          "SELECT 1 FROM twiggy.group_links WHERE digest=$1 AND owner=$2 AND expires_at>clock_timestamp() FOR SHARE",
          [digest(token.data), link.owner],
        )
      ).rowCount
    )
      throw fail("NOT_FOUND", "Group link expired or not found.", 404);
    const { state } = owner;
    const summary = groupAddItem(state, req.body ?? {}, clock());
    await c.query("UPDATE twiggy.accounts SET state=$2 WHERE id=$1", [
      link.owner,
      state,
    ]);
    await c.query(
      "INSERT INTO twiggy.audit_log(owner,tool,outcome,latency_ms,request_id) VALUES($1,'group_add_item','OK',0,$2)",
      [link.owner, requestId()],
    );
    return {
      restaurant_id: summary.restaurant_id,
      restaurant_name: summary.restaurant_name,
      items: summary.items,
      total: summary.total,
      effective_diet: stricterDiet(state.profile.diet, state.cart?.strict_diet),
      exclude_allergens: Array.from(
        new Set([
          ...(state.profile.allergens ?? []),
          ...(state.cart?.exclude_allergens ?? []),
        ]),
      ),
    };
  });
  res.json(result);
});
app.use(async (req, res, next) => {
  const bearer = req.headers.authorization;
  const token = bearer
    ? bearer.match(/^Bearer ([a-zA-Z0-9_-]{43})$/i)?.[1]
    : req.path === "/mcp"
      ? null
      : parseCookie(req.headers.cookie || "")[cookie];
  const {
    rows: [row],
  } = token
    ? await pool.query(
        "SELECT owner,kind,id FROM twiggy.tokens WHERE digest=$1 AND revoked_at IS NULL AND expires_at>now()",
        [digest(token)],
      )
    : { rows: [] };
  if (!row || Boolean(bearer) === (row.kind === "session")) {
    res.set("WWW-Authenticate", "Bearer");
    throw fail("UNAUTHORIZED", "Sign in or provide a valid token.", 401);
  }
  if (row.kind === "genie" && req.path !== "/mcp")
    throw fail("FORBIDDEN", "Tool access only.", 403);
  res.locals = { uid: row.owner, kind: row.kind, id: row.id };
  next();
});
app.use(limiter(test ? 3000 : 240, true));
app.use("/api/voice", (_req, res, next) => {
  if (res.locals.kind !== "session")
    throw fail("FORBIDDEN", "Sign in to use voice.", 403);
  res.set("Cache-Control", "no-store");
  next();
});
const locale = z.enum(["hi-IN", "en-IN"]);
app.get("/api/voice", (_req, res) => res.json({ backup: canTranscribe() }));
app.post("/api/voice/speak", limiter(15, true), async (req, res) => {
  const { text, lang } = z
    .strictObject({ text: z.string().trim().min(1).max(1500), lang: locale })
    .parse(req.body);
  try {
    res.type("audio/wav").send(await speak(text, lang));
  } catch {
    throw fail(
      "VOICE_UNAVAILABLE",
      "Speech playback unavailable. Use the written reply.",
      503,
    );
  }
});
app.post(
  "/api/voice/transcribe",
  limiter(6, true),
  express.raw({
    type: ["audio/webm", "audio/ogg", "audio/mp4", "audio/wav"],
    limit: "1mb",
    inflate: false,
  }),
  async (req, res) => {
    const lang = locale.parse(req.query.lang);
    if (!Buffer.isBuffer(req.body) || !req.body.length)
      throw fail("INVALID_INPUT", "Expected a short audio recording.", 415);
    try {
      res.json({
        text: await transcribe(req.body, req.get("content-type")!, lang),
      });
    } catch {
      throw fail(
        "VOICE_UNAVAILABLE",
        "Could not transcribe. Type your message instead.",
        503,
      );
    }
  },
);

app.post("/mcp", handle);
app.all("/mcp", (_req, res) => {
  res.set("Allow", "POST").sendStatus(405);
});
app.post("/api/logout", async (_req, res) => {
  await pool.query(
    "UPDATE twiggy.tokens SET revoked_at=now() WHERE id=$1 AND owner=$2",
    [res.locals.id, res.locals.uid],
  );
  res.clearCookie(cookie, { path: "/", secure: production });
  res.json({ ok: true });
});
app.use("/api/tokens", (_req, res, next) => {
  if (res.locals.kind !== "session")
    throw fail("FORBIDDEN", "Sign in first.", 403);
  next();
});
app.get("/api/tokens", async (_req, res) => {
  res.json({
    tokens: (
      await pool.query(
        "SELECT id,created_at,expires_at FROM twiggy.tokens WHERE owner=$1 AND kind='api' AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at DESC",
        [res.locals.uid],
      )
    ).rows,
  });
});
app.post("/api/tokens", limiter(10, true), async (_req, res) => {
  res.json(await issue(pool, res.locals.uid, "api", 2592000));
});
app.delete("/api/tokens", async (req, res) => {
  const r = await pool.query(
    "UPDATE twiggy.tokens SET revoked_at=now() WHERE owner=$1 AND id=$2 AND kind='api' AND revoked_at IS NULL",
    [res.locals.uid, z.uuid().parse(req.body?.id)],
  );
  if (!r.rowCount) throw fail("NOT_FOUND", "Token not found.", 404);
  res.json({ ok: true });
});
app.post("/api/group", limiter(10, true), async (_req, res) => {
  if (res.locals.kind !== "session")
    throw fail("FORBIDDEN", "Sign in to create a group order link.", 403);
  const token = randomBytes(32).toString("base64url");
  const {
    rows: [{ expires_at }],
  } = await transaction(async (c) => {
    await c.query("SELECT id FROM twiggy.accounts WHERE id=$1 FOR UPDATE", [
      res.locals.uid,
    ]);
    return c.query(
      "INSERT INTO twiggy.group_links(digest,owner,expires_at) VALUES($1,$2,clock_timestamp()+interval '2 hours') RETURNING expires_at",
      [digest(token), res.locals.uid],
    );
  });
  res.json({ token, expires_at });
});
app.delete("/api/group", async (_req, res) => {
  if (res.locals.kind !== "session")
    throw fail("FORBIDDEN", "Sign in to close a group order link.", 403);
  await transaction(async (c) => {
    await c.query("SELECT id FROM twiggy.accounts WHERE id=$1 FOR UPDATE", [
      res.locals.uid,
    ]);
    await c.query("DELETE FROM twiggy.group_links WHERE owner=$1", [
      res.locals.uid,
    ]);
  });
  res.json({ ok: true });
});
async function account(uid: string) {
  return (
    await pool.query("SELECT state,chat FROM twiggy.accounts WHERE id=$1", [
      uid,
    ])
  ).rows[0];
}
app.get("/api/profile", async (_req, res) => {
  res.json((await account(res.locals.uid)).state.profile);
});
app.put("/api/profile", async (req, res) => {
  if (res.locals.kind === "api")
    throw fail("FORBIDDEN", "Change preferences in your account.", 403);
  if (inFlightChats.has(res.locals.uid) || (await isChatLocked(res.locals.uid)))
    throw fail("BUSY", "A chat message is still processing.", 409);
  const profile = makeProfile(req.body);
  await transaction(async (c) => {
    await c.query(
      "UPDATE twiggy.accounts SET state=(state-'cart'-'confirmations')||jsonb_build_object('profile',$2::jsonb),chat='{}' WHERE id=$1",
      [res.locals.uid, profile],
    );
    await c.query("DELETE FROM twiggy.group_links WHERE owner=$1", [
      res.locals.uid,
    ]);
  });
  res.json(profile);
});
app.get("/api/restaurants", async (req, res) => {
  const args: Record<string, any> = {};
  for (const [k, v] of Object.entries(req.query)) {
    const key =
      (
        {
          veg: "veg_only",
          price: "max_price",
          max_eta: "max_eta_minutes",
        } as Record<string, string>
      )[k] ?? k;
    if (!/^[a-z][a-z_]+$/.test(key))
      throw fail("INVALID_INPUT", "Invalid filter.");
    args[key] = ["veg_only", "open_now", "jain_only"].includes(key)
      ? v === "true"
        ? true
        : v === "false"
          ? false
          : v
      : key === "exclude_allergens"
        ? String(v).split(",")
        : ["query", "city", "cuisine", "strict_diet"].includes(key)
          ? v
          : Number(v);
  }
  res.json(await service(res.locals.uid, "search_restaurants", args));
});
app.get("/api/restaurants/:id/menu", async (req, res) => {
  res.json(
    await service(res.locals.uid, "get_menu", {
      restaurant_id: req.params.id,
      include_blocked: req.query.include_blocked !== "false",
    }),
  );
});
app.get("/api/weather", async (_req, res) => {
  const { state } = await account(res.locals.uid);
  res.json({ weather: (await weatherFor(state.profile.city)) ?? null });
});
app.post("/api/cart/approval", async (req, res) => {
  if (res.locals.kind !== "session")
    throw fail("FORBIDDEN", "Approve from your signed-in Twiggy cart.", 403);
  const { confirmation_id, approve } = z
    .strictObject({ confirmation_id: z.uuid(), approve: z.boolean() })
    .parse(req.body);
  const start = Date.now();
  await transaction(async (db) => {
    const uid = res.locals.uid;
    const {
      rows: [{ state }],
    } = await db.query(
      "SELECT state FROM twiggy.accounts WHERE id=$1 FOR UPDATE",
      [uid],
    );
    decideReview(state, confirmation_id, approve, clock());
    await db.query("UPDATE twiggy.accounts SET state=$2 WHERE id=$1", [
      uid,
      state,
    ]);
    await db.query(
      "INSERT INTO twiggy.audit_log(owner,tool,outcome,latency_ms,request_id) VALUES($1,'assistant_review',$2,$3,$4)",
      [uid, approve ? "APPROVED" : "DECLINED", Date.now() - start, requestId()],
    );
  });
  res.json({ ok: true });
});
app.get("/api/cart", async (_req, res) => {
  res.json(
    await service(
      res.locals.uid,
      "view_cart",
      {},
      { kind: res.locals.kind, id: res.locals.id },
    ),
  );
});
for (const [path, name] of [
  ["cart", "add_to_cart"],
  ["orders/preview", "preview_order"],
  ["orders", "place_order"],
]) {
  app.post("/api/" + path, async (req, res) => {
    res.json(
      await service(res.locals.uid, name, req.body ?? {}, {
        kind: res.locals.kind,
        id: res.locals.id,
      }),
    );
  });
}
app.get("/api/orders", async (_req, res) => {
  const { state } = await account(res.locals.uid);
  res.json({
    orders: (state.orders ?? [])
      .slice(-100)
      .reverse()
      .map((o: any) =>
        execute(
          { profile: state.profile, orders: [o] },
          "track_order",
          {},
          clock(),
        ),
      ),
  });
});
// Only send invalidation events. The browser refreshes through authenticated REST.
app.get("/api/events", limiter(12, true), async (_req, res) => {
  const { state } = await account(res.locals.uid);
  const at = clock();
  const times: number[] = (state.orders ?? [])
    .slice(-100)
    .filter((o: any) => !o.cancelled_at)
    .flatMap((o: any) =>
      o.timeline.map((event: any) => Date.parse(event.at) - at),
    )
    .filter((ms: number) => ms > 0 && ms < 55000);
  res.set({
    "Content-Type": "text/event-stream",
    "X-Accel-Buffering": "no",
    "Cache-Control": "no-store",
  });
  res.write("retry: 3000\n: connected\n\n");
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  for (const delay of new Set(times.map((ms) => Math.ceil(ms / 500) * 500)))
    timers.push(setTimeout(() => res.write("data: refresh\n\n"), delay));
  timers.push(setTimeout(() => res.end(), 55000));
  res.once("close", () => timers.forEach((t) => clearTimeout(t)));
});
app.get("/api/orders/:id", async (req, res) => {
  res.json(
    await service(res.locals.uid, "track_order", { order_id: req.params.id }),
  );
});
app.post("/api/orders/:id/cancel", async (req, res) => {
  res.json(
    await service(res.locals.uid, "cancel_order", { order_id: req.params.id }),
  );
});
app.use("/api/chat", (_req, res, next) => {
  if (res.locals.kind === "api")
    throw fail("FORBIDDEN", "Sign in to chat.", 403);
  next();
});
app.get("/api/chat", async (_req, res) => {
  res.json({ messages: (await account(res.locals.uid)).chat.messages ?? [] });
});
// These are fixed SQL expressions, never interpolated client input.
function retirePreviewSql(
  id: "$6" | "chat #>> '{session,pending,preview,confirmation_id}'",
) {
  return `(CASE WHEN (${id})::text IS NULL THEN state ELSE
        jsonb_set(state,'{confirmations}',coalesce((
         SELECT jsonb_agg(item ORDER BY seq)
         FROM jsonb_array_elements(state->'confirmations') WITH ORDINALITY AS approvals(item,seq)
         WHERE item->>'id' IS DISTINCT FROM (${id}) OR item->>'used_at' IS NOT NULL
        ),'[]'::jsonb)) END)`;
}
app.delete("/api/chat", async (_req, res) => {
  if (inFlightChats.has(res.locals.uid) || (await isChatLocked(res.locals.uid)))
    throw fail("BUSY", "A chat message is still processing.", 409);
  await pool.query(
    `UPDATE twiggy.accounts SET chat='{}',state=${retirePreviewSql("chat #>> '{session,pending,preview,confirmation_id}'")} WHERE id=$1`,
    [res.locals.uid],
  );
  res.json({ ok: true });
});
let activeSessionChats = 0;
let activeEvalChats = 0;
const inFlightChats = new Set<string>();

app.post("/api/chat", limiter(test ? 1000 : 24, true), async (req, res) => {
  const { message, expected_confirmation_id, expected_kind } = z
    .strictObject({
      expected_kind: z.string().max(30).optional(),
      expected_confirmation_id: z.uuid().optional(),
      message: z
        .string()
        .min(1)
        .max(1500)
        .refine((s) => s.trim().length > 0),
    })
    .parse(req.body);
  const uid = res.locals.uid,
    isEval = res.locals.kind === "eval",
    stream = req.headers.accept === "application/x-ndjson";
  if (inFlightChats.has(uid))
    throw fail("BUSY", "A previous message is still processing.", 409);
  if (isEval ? activeEvalChats >= (test ? 6 : 4) : activeSessionChats >= 6)
    throw fail("BUSY", "Chat busy. Retry shortly.", 503);
  if (!(await acquireChatLock(uid, 60)))
    throw fail("BUSY", "A previous message is still processing.", 409);
  inFlightChats.add(uid);
  if (isEval) activeEvalChats++;
  else activeSessionChats++;
  try {
    const { state, chat } = await account(uid);
    const pending = chat.session?.pending;
    if (
      (expected_confirmation_id &&
        expected_confirmation_id !== pending?.preview?.confirmation_id) ||
      (expected_kind && expected_kind !== pending?.kind)
    )
      throw fail(
        "CONFLICT",
        "This review changed in another tab. Refresh before confirming.",
        409,
      );
    if (
      res.locals.kind === "session" &&
      pending?.preview &&
      !expected_confirmation_id &&
      isApproval(message)
    )
      throw fail(
        "CONFLICT",
        "Refresh to review the current order before confirming.",
        409,
      );
    const before = JSON.stringify(chat);
    const currentHour = Math.floor(Date.now() / 3600000);
    const day = Math.floor(currentHour / 24);
    const previous = state.llm_usage?.day === day ? state.llm_usage : undefined;
    const llmUsage = {
      requests: Number(previous?.requests ?? 0),
      tokens: Number(previous?.tokens ?? 0),
    };
    const key = await issue(pool, uid, "genie", 120);
    const trace: any[] = [];
    let answer: any;
    try {
      const client = await connect(local, key.token);
      try {
        const call = caller(client, (e) => {
          trace.push(e);
          if (stream) {
            if (!res.headersSent) res.type("application/x-ndjson");
            res.write(JSON.stringify(e) + "\n");
          }
        });
        const sessionState = (chat.session ??= {});
        sessionState.usage = llmUsage;
        const reply = await turn(
          sessionState,
          state.profile,
          message,
          call,
          clock(),
        );
        delete sessionState.usage;
        answer = { ...reply, role: "assistant", trace };
        chat.messages = [
          ...(chat.messages ?? []),
          { role: "user", text: message },
          answer,
        ].slice(-40);
      } finally {
        await client.close();
      }
    } finally {
      await pool
        .query("DELETE FROM twiggy.tokens WHERE id=$1 AND owner=$2", [
          key.id,
          uid,
        ])
        .catch(() => {});
    }
    const persistedUsage = {
      day,
      requests: llmUsage.requests,
      tokens: llmUsage.tokens,
    };
    // Retire only the abandoned Genie approval in the same conditional save.
    // Keep consumed receipts and the current high-value second approval.
    const priorId = pending?.preview?.confirmation_id;
    const retire =
      priorId && priorId !== chat.session?.pending?.preview?.confirmation_id
        ? priorId
        : null;
    const saved = await pool.query(
      `UPDATE twiggy.accounts SET chat=$2, state=
       ${retirePreviewSql("$6")}
       ||jsonb_build_object('llm_usage',$5::jsonb)
       WHERE id=$1 AND chat=$3::jsonb AND state->'profile'=$4::jsonb`,
      [uid, chat, before, state.profile, persistedUsage, retire],
    );
    if (!saved.rowCount)
      throw fail(
        "CONFLICT",
        "Conversation changed. Refresh your account.",
        409,
      );
    if (stream && !res.headersSent) res.type("application/x-ndjson");
    if (stream) {
      for (const delta of answer.text.match(/\S+\s*|\s+/gu) ?? [])
        res.write(JSON.stringify({ delta }) + "\n");
      res.end(JSON.stringify({ final: answer }) + "\n");
    } else res.json(answer);
  } finally {
    inFlightChats.delete(uid);
    if (isEval) activeEvalChats--;
    else activeSessionChats--;
    await releaseChatLock(uid);
  }
});
app.use((_req, _res, next) => next(fail("NOT_FOUND", "Not found.", 404)));
app.use(((e, req, res, _next) => {
  const p = problem(e);
  if (p.code === "INTERNAL_ERROR" && e.type?.startsWith("entity."))
    Object.assign(p, {
      code: "INVALID_INPUT",
      message: "Invalid JSON or request too large.",
    });
  if (p.code === "INTERNAL_ERROR")
    diagnostic("request_failed", {
      method: req.method,
      route: req.route?.path?.toString() ?? "middleware",
      reason: errorCategory(e),
    });
  if (res.headersSent) {
    res.end(JSON.stringify({ final: { ...p, text: p.message } }) + "\n");
    return;
  }
  res
    .status(
      e.status ??
        (p.code === "NOT_FOUND"
          ? 404
          : p.code === "INTERNAL_ERROR"
            ? 500
            : 400),
    )
    .json(p);
}) as express.ErrorRequestHandler);
const server = app.listen(port, process.env.HOST || "127.0.0.1", () =>
  console.log("Twiggy listening on " + local),
);
const retention = setInterval(
  () =>
    void cleanup().catch((e) =>
      diagnostic("cleanup_failed", { reason: errorCategory(e) }),
    ),
  3600000,
);
retention.unref();
for (const sig of ["SIGTERM", "SIGINT"])
  process.once(sig, () => {
    clearInterval(retention);
    server.close(() => void pool.end());
  });
