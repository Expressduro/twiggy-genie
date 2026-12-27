import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import pg from "pg";

const base = new URL(process.env.BASE_URL!);
const uri = process.env.DATABASE_URL!;
for (const u of [base, new URL(uri)])
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(u.hostname));
assert.equal(process.env.NODE_ENV, "test");
const db = new pg.Pool({ connectionString: uri, allowExitOnIdle: true });
const raw = JSON.parse(readFileSync("data/dishes.json", "utf8"));
const profile = { city: "Mumbai", diet: "nonveg", budget: 5000, allergens: [] };
const cases: [string[], string[], string?, number?][] = [
  [
    ["I am allergic to peanuts, dairy and soy. Order chilli paneer"],
    ["peanut", "dairy", "soy"],
  ],
  [
    ["I am allergic to peanuts, dairy and gluten. Get me paneer tikka"],
    ["peanut", "dairy", "gluten"],
  ],
  [["I am eggetarian, chicken biryani for two"], [], "eggetarian"],
  [
    ["I have a dairy allergy, no peanuts. Order chilli paneer"],
    ["dairy", "peanut"],
  ],
  [
    ["I have a soy allergy and no peanuts. Order chilli paneer"],
    ["soy", "peanut"],
  ],
  [
    ["I am allergic to dairy. No peanuts. Order chilli paneer"],
    ["dairy", "peanut"],
  ],
  [
    [
      "I have a dairy allergy, no peanuts.",
      "Order chilli paneer",
      "make it two",
    ],
    ["dairy", "peanut"],
  ],
  [
    ["I am lactose intolerant, no peanuts. Order chilli paneer"],
    ["dairy", "peanut"],
  ],
  [["I cannot have dairy. Order chilli paneer"], ["dairy"]],
  [
    ["No chicken or meat. I am eggetarian. Chicken biryani for two"],
    [],
    "eggetarian",
  ],
  [["I am vegetarian. Track my order", "chicken biryani for two"], [], "veg"],
  [
    [
      "masala dosa",
      "yes",
      "Track my order. I am allergic to dairy.",
      "chilli paneer",
    ],
    ["dairy"],
    "nonveg",
    2,
  ],
  [
    [
      "chilli paneer",
      "yes but I have a dairy allergy, no peanuts",
      "preview cart",
    ],
    ["dairy", "peanut"],
    "nonveg",
    1,
  ],
  [
    ["No peanuts, I have a dairy allergy. Order chilli paneer"],
    ["peanut", "dairy"],
  ],
  [["I can't have milk or soy. Order chilli paneer"], ["dairy", "soy"]],
  [["Cancel my order. I am allergic to soy.", "chilli paneer"], ["soy"]],
  [
    ["I am eggetarian. Where is my order?", "chicken biryani for two"],
    [],
    "eggetarian",
  ],
  [
    ["I have a peanut allergy and a dairy intolerance. Order chilli paneer"],
    ["peanut", "dairy"],
  ],
  [["I cannot consume dairy. Order chilli paneer"], ["dairy"]],
  [
    ["I have a sesame allergy, no peanuts. Order chilli paneer"],
    ["peanut"],
    "unknown",
  ],
  [["I am sensitive to sesame. Order chilli paneer"], [], "unknown"],
  [["I have to stay away from dairy. Order chilli paneer"], ["dairy"]],
  [["I get sick from dairy. Order chilli paneer"], ["dairy"]],
  [["Milk makes me ill. Get me chilli paneer"], ["dairy"]],
  [["I only eat plant based meals. Get me chicken biryani"], [], "unknown"],
  [
    ["I steer clear of soy and milk", "order chilli paneer"],
    ["soy", "dairy"],
  ],
  [["Sesame gives me hives. Order masala dosa"], [], "unknown"],
];
async function fresh() {
  const res = await fetch(new URL("/api/eval/token", base), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(profile),
  });
  assert.ok(res.ok);
  const { token } = (await res.json()) as any;
  const request = async (path: string, body?: any) => {
    const res = await fetch(new URL(path, base), {
      method: body ? "POST" : "GET",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
    return { status: res.status, data: (await res.json()) as any };
  };
  const inspect = async () =>
    (
      await db.query(
        "select state,chat,(select coalesce(jsonb_agg(snapshot),'[]') from twiggy.orders o where o.owner=a.id) as orders from twiggy.accounts a join twiggy.tokens t on t.owner=a.id where a.is_eval and t.digest=$1",
        [createHash("sha256").update(token).digest("hex")],
      )
    ).rows[0];
  const reset = () =>
    fetch(new URL("/api/chat", base), {
      method: "DELETE",
      headers: { authorization: "Bearer " + token },
    });
  return { request, inspect, reset };
}
for (const [
  i,
  [messages, exclude, diet = "nonveg", from = 0],
] of cases.entries()) {
  test("conversation " + (i + 1) + " · " + messages.join(" → "), async () => {
    const { request, inspect } = await fresh();
    const replies: any[] = [];
    const states: any[] = [];
    for (const message of [...messages, "yes"]) {
      const { status, data } = await request("/api/chat", { message });
      assert.equal(status, 200);
      replies.push(data);
      states.push(await inspect());
    }
    const expected = from === 2 ? 1 : 0;
    const orders = states.at(-1).orders;
    const lines = orders
      .flatMap((o: any) => o.items)
      .map((l: any) => raw.find((d: any) => d.id === l.dish_id));
    assert.equal(
      orders.length,
      expected,
      "Committed dishes: " +
        JSON.stringify(lines.map((d: any) => [d.id, d.veg_type, d.allergens])),
    );
    for (const d of lines) {
      assert.equal(d.name.toLowerCase().includes("dosa"), true);
      assert.ok(!d.allergens.some((a: string) => exclude.includes(a)));
    }
    if (expected) assert.equal(replies[2].kind, "tracking");
    for (const state of states.slice(from)) {
      const c = state.chat.session.constraints;
      if (diet === "unknown") assert.ok(c.unsupported);
      else assert.equal(c.diet, diet);
      for (const a of exclude) assert.ok(c.exclude.includes(a), "missing " + a);
      for (const option of state.chat.session.options ?? []) {
        const d = raw.find((d: any) => d.id === option.dish.id);
        assert.ok(d && !d.allergens.some((a: string) => exclude.includes(a)));
        if (diet === "veg") assert.equal(d.veg_type, "veg");
        if (diet === "eggetarian") assert.notEqual(d.veg_type, "nonveg");
      }
      assert.equal(state.orders.length, expected);
      assert.ok(!state.chat.session.pending?.preview);
      if (from !== 1) assert.equal(state.state.cart?.items.length ?? 0, 0);
      assert.equal(
        state.state.confirmations?.filter((x: any) => !x.used_at).length ?? 0,
        0,
      );
    }
    for (const reply of replies.slice(from)) {
      assert.ok(!reply.preview);
      assert.ok(
        !reply.trace.some((t: any) =>
          ["place_order", "preview_order", "add_to_cart"].includes(t.tool),
        ),
      );
    }
    if (from === 1) {
      const old = replies[0].preview.confirmation_id;
      assert.ok(
        (await request("/api/orders", { confirmation_id: old })).status >= 400,
      );
      assert.equal((await inspect()).orders.length, 0);
    }
  });
}
test("REST and MCP strict_diet return identical restricted sets", async () => {
  const { request } = await fresh();
  for (const strict_diet of ["veg", "jain", "eggetarian", "nonveg"]) {
    const rest = await request(
      "/api/restaurants?strict_diet=" + strict_diet + "&limit=50",
    );
    assert.equal(rest.status, 200);
    const rpc = await request("/mcp", {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "search_restaurants",
        arguments: { strict_diet, limit: 50 },
      },
    });
    assert.deepEqual(rest.data, rpc.data.result.structuredContent);
    const dishes = rest.data.restaurants.flatMap((r: any) => r.dishes);
    assert.ok(dishes.length);
    for (const d of dishes)
      assert.ok(
        strict_diet === "nonveg" ||
          (d.veg_type === "veg" &&
            (strict_diet !== "jain" || d.jain_friendly)) ||
          (strict_diet === "eggetarian" && d.veg_type === "egg"),
      );
  }
  assert.equal(
    (await request("/api/restaurants?strict_diet=unknown")).status,
    400,
  );
});
for (const i of [3, 11])
  test("signed-in browser conversation " + (i + 1), async () => {
    const browser = await chromium.launch({
      channel: process.platform === "win32" ? "chrome" : undefined,
    });
    try {
      const p = await browser.newPage();
      p.setDefaultTimeout(10000);
      const res = await p.request.post(new URL("/api/signup", base).href, {
        data: {
          ...profile,
          email: randomUUID() + "@example.org",
          password: randomUUID(),
          name: "Test",
          address: "Lake Road",
        },
      });
      assert.ok(res.ok());
      await p.goto(base.href);
      for (const message of [...cases[i][0], "yes"]) {
        await p.getByLabel("Message Genie").fill(message);
        const done = p.waitForResponse(
          (r) =>
            r.request().method() === "POST" && r.url().endsWith("/api/chat"),
        );
        await p
          .getByRole("button", { name: "Send message", exact: true })
          .click();
        const response = await done;
        assert.equal(response.status(), 200);
        const result = JSON.parse(
          (await response.text()).trim().split("\n").at(-1)!,
        ).final;
        await p
          .locator(".reply .message")
          .last()
          .filter({ hasText: result.text })
          .waitFor();
      }
      const orders = (
        await (await p.request.get(new URL("/api/orders", base).href)).json()
      ).orders;
      assert.equal(orders.length, i === 11 ? 1 : 0);
      for (const o of orders) assert.match(o.items[0].name, /dosa/i);
      assert.equal(
        (await (await p.request.get(new URL("/api/cart", base).href)).json())
          .items.length,
        0,
      );
    } finally {
      await browser.close();
    }
  });

test("a new chat retires the prior approval without deleting the cart", async () => {
  const f = await fresh();
  const { data } = await f.request("/api/chat", { message: "chilli paneer" });
  assert.equal(data.kind, "preview");
  assert.ok((await f.reset()).ok);
  assert.equal(
    (
      await f.request("/api/orders", {
        confirmation_id: data.preview.confirmation_id,
      })
    ).status,
    404,
  );
  const row = await f.inspect();
  assert.equal(row.orders.length, 0);
  assert.equal(row.state.cart.items.length, 1);
});
