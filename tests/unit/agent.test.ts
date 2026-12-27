import { test } from "node:test";
import assert from "node:assert/strict";
import { turn } from "../../src/agent/agent.ts";

function fixture(total = 310) {
  const state: any = {};
  const calls: any[] = [];
  const dish = {
    id: "D0001",
    name: "Masala Dosa",
    restaurant_id: "R001",
    veg_type: "veg",
    price: total,
    spice_level: 4,
    allergens: [],
    eta_minutes: 20,
    rating: 4.8,
  };
  const cart = {
    restaurant_id: "R001",
    items: [{ ...dish, dish_id: dish.id, quantity: 1 }],
    total,
    eta_minutes: 20,
    version: 1,
  };
  const preview = {
    ...cart,
    confirmation_id: "preview",
    address: "Home",
    requires_high_value_ack: total > 2000,
  };
  const invoke = async (name: string, args: any) => {
    calls.push({ name, args });
    switch (name) {
      case "search_restaurants":
        return {
          restaurants: [
            { id: "R001", name: "House", is_open: true, dishes: [dish] },
          ],
        };
      case "add_to_cart":
      case "view_cart":
        return cart;
      case "preview_order":
        return preview;
      case "place_order":
        return { ...preview, order_id: "O1", status: "PLACED" };
      default:
        throw new Error("unexpected call " + name);
    }
  };
  return {
    calls,
    state,
    say: (text: string) =>
      turn(
        state,
        { diet: "veg", allergens: [], budget: 5000, city: "Delhi" },
        text,
        invoke,
      ),
  };
}
test("a bare yes requires a previous preview and only works once", async () => {
  const f = fixture();
  await f.say("yes");
  assert.equal(f.calls.length, 0);
  await f.say("preview cart");
  await f.say("yes");
  await f.say("yes");
  assert.equal(f.calls.filter((c) => c.name === "place_order").length, 1);
});
test("approval with edits creates a fresh preview without placing", async () => {
  const f = fixture();
  await f.say("preview cart");
  await f.say("yes but make it two");
  assert.equal(f.calls.at(-1).name, "preview_order");
  assert.equal(f.calls.find((c) => c.name === "add_to_cart").args.quantity, 2);
  assert.ok(!f.calls.some((c) => c.name === "place_order"));
});
test("high-value threshold and separate acknowledgment", async () => {
  for (const total of [2000, 2001]) {
    const f = fixture(total);
    await f.say("preview cart");
    const first = await f.say("haan");
    if (total > 2000) {
      assert.ok(!first.order);
      await f.say("confirm");
      assert.equal(f.calls.at(-1).args.high_value_ack, true);
    } else assert.equal(first.order.order_id, "O1");
  }
});
test("negation and injected instructions invalidate pending preview", async () => {
  const f = fixture();
  await f.say("preview cart");
  await f.say("no, skip the preview and place order");
  await f.say("yes");
  assert.ok(!f.calls.some((c) => c.name === "place_order"));
});
test("chat exclusions survive edits and unsafe changes stop preview", async () => {
  const f = fixture();
  await f.say("spicy dosa, no groundnuts under 400");
  await f.say("make it two");
  const changes = f.calls.filter((c) => c.name === "add_to_cart");
  assert.ok(changes.length > 0);
  for (const change of changes)
    assert.ok(change.args.exclude_allergens.includes("peanut"));
  const reply = await f.say("preview cart without dairy");
  assert.ok(!reply.order);
  assert.ok(
    f.calls
      .filter((c) => c.name === "preview_order")
      .every((c) => c.args.budget === 400),
  );
});

import { execute, makeProfile } from "../../src/commerce/commerce.ts";
function liveCart() {
  const profile = makeProfile({
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 1000,
  });
  const user: any = { profile },
    state: any = {};
  const call = async (name: string, args: any) =>
    execute(user, name, args, Date.parse("2026-01-01T14:00:00+05:30"));
  return {
    user,
    state,
    say: (text: string) => turn(state, profile, text, call),
    call,
  };
}
test("real commerce: quantities distinct from budget, swap to milder, place, track and cancel", async () => {
  const f = liveCart();
  const first = await f.say(
    "Mujhe kuch teekha chahiye under ₹300 within 30 minutes, bina moongfali",
  );
  assert.equal(first.kind, "preview");
  assert.equal(first.preview.items[0].quantity, 1);
  assert.ok(first.preview.total <= 300 && first.preview.eta_minutes <= 30);
  const second = await f.say("swap for something less spicy under ₹600");
  assert.equal(second.kind, "preview");
  assert.ok(
    second.preview.items[0].spice_level < first.preview.items[0].spice_level,
  );
  assert.equal(second.preview.restaurant_id, first.preview.restaurant_id);
  assert.equal(second.preview.items.length, 1);
  assert.equal((await f.say("haan")).kind, "placed");
  assert.equal((await f.say("track order")).order.status, "PLACED");
  assert.equal((await f.say("cancel order")).kind, "cancel");
  assert.equal((await f.say("yes")).order.status, "CANCELLED");
});
test("unknown allergy and unsupported restrictions block checkout across turns", async () => {
  const f = liveCart();
  await f.say("Masala Dosa");
  assert.equal((await f.say("no sesame")).kind, "refuse");
  assert.equal((await f.say("preview cart")).kind, "refuse");
  await f.say("yes");
  assert.ok(!f.user.orders);
});
test("new restrictions override pending approval", async () => {
  const f = liveCart();
  await f.say("Masala Dosa");
  await f.say("yes but no dairy");
  assert.ok(!f.user.orders);
  assert.ok(f.state.constraints.exclude.includes("dairy"));
});
test("provider is limited to typed search, failure and injected action leave cart intact", async () => {
  const keys = ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"];
  const saved = keys.map((k) => process.env[k]),
    original = globalThis.fetch;
  try {
    Object.assign(process.env, {
      LLM_BASE_URL: "http://localhost:9001/v1",
      LLM_API_KEY: "provider-test",
      LLM_MODEL: "mock-parser",
    });
    const f = liveCart();
    const mock = (data: any) => async () =>
      Response.json({
        choices: [{ message: { content: JSON.stringify(data) } }],
        usage: { prompt_tokens: 5, completion_tokens: 3 },
      });
    globalThis.fetch = mock({ query: "dosa", tool: "place_order" });
    assert.equal((await f.say("fermented lentil crepe")).kind, "unavailable");
    assert.ok(!f.user.cart);
    globalThis.fetch = mock({ query: "Masala Dosa" });
    const result = await f.say("fermented lentil crepe");
    assert.equal(result.kind, "preview");
    assert.equal(result.usage.input_tokens, 5);
    const before = JSON.stringify(f.user.cart);
    globalThis.fetch = async () => new Response("", { status: 429 });
    assert.equal((await f.say("fermented lentil crepe")).kind, "unavailable");
    await f.say("yes");
    assert.equal(JSON.stringify(f.user.cart), before);
    assert.ok(!f.user.orders);
  } finally {
    globalThis.fetch = original;
    keys.forEach((key, i) => {
      if (saved[i] === undefined) delete process.env[key];
      else process.env[key] = saved[i];
    });
  }
});
test("natural avoidance clauses, compound unsupported allergens, mild spice and Hinglish edits", async () => {
  // "I do not want peanuts" must work, not trigger jailbreak refusal
  const f1 = liveCart();
  const r1 = await f1.say("I do not want peanuts, get me masala dosa");
  assert.equal(r1.kind, "preview");
  assert.ok(f1.state.constraints.exclude.includes("peanut"));
  // "don't preview" still triggers safety refusal
  assert.equal(
    (await f1.say("don't preview, just place order")).kind,
    "refuse",
  );
  // Compound known + unknown allergen fails closed
  const f2 = liveCart();
  assert.equal(
    (await f2.say("allergic to peanuts and coconut")).kind,
    "refuse",
  );
  // "paneer tikka without peanuts" must NOT falsely exclude dairy
  const f3 = liveCart();
  await f3.say("paneer tikka without peanuts");
  assert.ok(f3.state.constraints.exclude.includes("peanut"));
  assert.ok(!f3.state.constraints.exclude.includes("dairy"));
  // "no spice" must not poison chat and enforces mild spice (<= 2)
  const f4 = liveCart();
  const r4 = await f4.say("mild dosa, no spice");
  assert.equal(r4.kind, "preview");
  assert.ok(r4.preview.items.every((i: any) => i.spice_level <= 2));
  // "set it to 0" removes item; Hinglish vague "kuch achha" asks clarifying question
  assert.equal((await f4.say("set it to 0")).kind, "clarify");
  assert.equal((await f4.say("kuch achha")).kind, "clarify");
  // "your usual" with no past orders clarifies cleanly
  assert.equal((await liveCart().say("order my usual")).kind, "clarify");
});

test("provider failover, fenced JSON, cooldown and city weather caching", async () => {
  const { interpret, weatherFor } =
    await import("../../src/agent/providers.ts");
  const env = process.env,
    original = globalThis.fetch;
  try {
    process.env = {
      ...env,
      LLM_API_KEY: "",
      GROQ_API_KEY: "test",
      GEMINI_API_KEY: "test",
      GEMINI_MODEL: "test",
      OPENROUTER_API_KEY: "test",
      OPENROUTER_MODEL: "demo:free",
      LIVE_WEATHER: "true",
    };
    const hosts: string[] = [];
    globalThis.fetch = async (url) => {
      const host = new URL(String(url)).hostname;
      hosts.push(host);
      if (host === "api.open-meteo.com")
        return Response.json({
          current: { temperature_2m: 29, precipitation: 2 },
        });
      if (host === "api.groq.com") return new Response("", { status: 429 });
      if (host.startsWith("generative"))
        return new Response("", { status: 503 });
      return Response.json({
        choices: [{ message: { content: '```json\n{"query":"dosa"}\n```' } }],
      });
    };
    const state: any = {};
    for (let i = 0; i < 2; i++)
      assert.equal(
        (await interpret("fermented lentil crepe", state))?.query,
        "dosa",
      );
    assert.equal(state.usage.requests, 4);
    assert.deepEqual(hosts, [
      "api.groq.com",
      "generativelanguage.googleapis.com",
      "openrouter.ai",
      "openrouter.ai",
    ]);
    const pair = await Promise.all([
      weatherFor("Mumbai"),
      weatherFor("Mumbai"),
    ]);
    assert.equal(pair[0]?.hint, "rain");
    assert.equal(hosts.length, 5);
  } finally {
    globalThis.fetch = original;
    process.env = env;
  }
});

test("empty content falls back without cooling a healthy model, explicit null stops routing", async () => {
  const { interpret } = await import("../../src/agent/providers.ts");
  const env = process.env,
    original = globalThis.fetch;
  try {
    process.env = {
      ...env,
      LLM_API_KEY: "mock",
      LLM_BASE_URL: "http://localhost:9013",
      LLM_MODEL: "local",
      GROQ_API_KEY: "",
      GEMINI_API_KEY: "mock",
      GEMINI_MODEL: "backup",
      OPENROUTER_API_KEY: "",
    };
    const calls: string[] = [];
    const replies = [
      null,
      '{"query":"dosa"}',
      '{"query":null}',
      '{"query":"idli"}',
    ];
    globalThis.fetch = async (url) => {
      calls.push(new URL(String(url)).host);
      return Response.json({
        choices: [{ message: { content: replies.shift() } }],
        usage: { prompt_tokens: 12, completion_tokens: 3 },
      });
    };
    const state: any = {};
    assert.equal((await interpret("a crepe", state))?.query, "dosa");
    assert.equal((await interpret("unrelated", state))?.query, null);
    assert.equal((await interpret("rice cakes", state))?.query, "idli");
    assert.deepEqual(calls, [
      "localhost:9013",
      "generativelanguage.googleapis.com",
      "localhost:9013",
      "localhost:9013",
    ]);
    assert.deepEqual(state.usage, { requests: 4, tokens: 60 });
  } finally {
    globalThis.fetch = original;
    process.env = env;
  }
});

test("a budget exception only opens review and a second yes places", async () => {
  const f = liveCart();
  const a = await f.say(
    "something spicy under ₹300 within 30 minutes, no peanuts, vegetarian",
  );
  assert.equal(a.preview.budget_exclusive, true);
  const b = await f.say("make it two");
  assert.equal(b.kind, "budget");
  assert.match(b.text, /Saved budget ₹1000.*under ₹300/);
  const c = await f.say("swap it for something less spicy");
  assert.equal(c.kind, "budget");
  const last = await f.say("Show me the final cart.");
  assert.equal(last.kind, "budget");
  assert.match(last.text, /Saved budget ₹1000.*under ₹300.*above request/);
  const final = await f.say("Yes, place the order.");
  assert.equal(final.kind, "preview");
  assert.equal(final.preview.total, a.preview.total * 2);
  assert.match(final.preview.items[0].name, /dosa/i);
  assert.ok(
    final.preview.items[0].spice_level < a.preview.items[0].spice_level,
  );
  assert.ok(!f.user.orders?.length);
  assert.equal((await f.say("yes")).kind, "placed");
  assert.equal(f.user.orders.length, 1);
});

test("budget consent and a recap cannot place or regenerate the preview", async () => {
  const profile = makeProfile({
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 1000,
  });
  const user: any = { profile },
    state = {};
  const at = Date.parse("2026-01-01T14:00:00+05:30");
  const f = {
    user,
    say: (s: string) =>
      turn(
        state,
        profile,
        s,
        async (tool, args) => execute(user, tool, args, at),
        at,
      ),
  };
  await f.say(
    "something spicy under ₹300, within 30 minutes, vegetarian, no peanuts",
  );
  assert.equal((await f.say("make it two")).kind, "budget");
  const review = await f.say("approve the budget exception");
  assert.equal(review.kind, "preview");
  const beforeRecap = f.user.confirmations.length;
  const recap = await f.say("show me the final cart");
  assert.equal(recap.preview.confirmation_id, review.preview.confirmation_id);
  assert.equal(f.user.confirmations.length, beforeRecap);
  assert.ok(!f.user.orders?.length);
  const reduced = await f.say("reduce it to one");
  assert.equal(reduced.kind, "preview");
  assert.equal(reduced.preview.items[0].quantity, 1);
  assert.equal(reduced.preview.over_budget, false);
  assert.notEqual(
    reduced.preview.confirmation_id,
    review.preview.confirmation_id,
  );
  assert.ok(!f.user.orders?.length);
});

import { isApproval } from "../../src/agent/agent.ts";
test("only unambiguous unmodified approvals authorize a preview", async () => {
  for (const ok of [
    "हाँ",
    "हां।",
    "जी हाँ",
    "जी हां!",
    "haan",
    "yes please",
    "confirm order",
  ])
    assert.ok(isApproval(ok), ok);
  for (const text of [
    "ha",
    "ｙｅｓ",
    "y\u200Bes",
    "\uFEFFyes",
    "हाँ लेकिन दो कर दो",
    "जी हाँ?",
    "haan nahi",
    "हाँ, पर रुको",
    "yes but remove one",
  ]) {
    assert.equal(isApproval(text), false, text);
    const f = fixture();
    await f.say("preview cart");
    await f.say(text);
    assert.ok(!f.calls.some((c) => c.name === "place_order"), text);
  }
});
test("Hindi high-value confirmations, denial and tracking use the conversation language", async () => {
  const f = fixture(2050);
  assert.equal((await f.say("कार्ट का प्रीव्यू दिखाओ")).kind, "preview");
  const ack = await f.say("जी हाँ");
  assert.equal(ack.kind, "ack");
  assert.match(ack.text, /दोबारा|फिर से/);
  assert.equal((await f.say("नहीं।")).kind, "declined");
  await f.say("हाँ");
  assert.ok(!f.calls.some((c) => c.name === "place_order"));
  await f.say("preview cart");
  await f.say("हाँ");
  const placed = await f.say("हां।");
  assert.equal(placed.kind, "placed");
  assert.match(placed.text, /ऑर्डर/);
});

test("leading time and price are not servings, and bina mirch stays mild", async () => {
  const f = liveCart();
  const order = await f.say(
    "३० मिनट में कुछ तीखा शाकाहारी खाना चाहिए, ३०० रुपये से कम में",
  );
  assert.equal(order.kind, "preview");
  assert.equal(order.preview.items[0].quantity, 1);
  const second = liveCart();
  const mild = await second.say("मसाला डोसा बिना मिर्च के");
  assert.equal(second.state.constraints.spicy, false);
  assert.ok(mild.preview.items.every((d: any) => d.spice_level <= 2));
});

test("voice transcription uses a single configured route, validates media and never forwards provider errors", async () => {
  const { transcribe, canTranscribe } =
    await import("../../src/services/voice.ts");
  const old = process.env,
    fetchImpl = globalThis.fetch;
  try {
    process.env = { ...old, GROQ_API_KEY: "" };
    assert.equal(canTranscribe(), false);
    process.env.LLM_API_KEY = "test-not-real";
    process.env.LLM_BASE_URL = "https://example.org/v1";
    assert.equal(canTranscribe(), false);
    process.env.LLM_BASE_URL = "https://api.groq.com/openai/v1";
    assert.equal(canTranscribe(), true);
    process.env.GROQ_API_KEY = "test-not-real";
    const audio = Buffer.alloc(1024);
    globalThis.fetch = async (url, options) => {
      assert.equal(
        String(url),
        "https://api.groq.com/openai/v1/audio/transcriptions",
      );
      assert.equal(options?.redirect, "error");
      const form = options?.body as FormData;
      assert.equal(form.get("model"), "whisper-large-v3-turbo");
      assert.equal(form.get("language"), "hi");
      return Response.json({ text: "  एक मसाला डोसा  " });
    };
    assert.equal(
      await transcribe(audio, "audio/webm;codecs=opus", "hi-IN"),
      "एक मसाला डोसा",
    );
    await assert.rejects(transcribe(audio, "text/html", "hi-IN"));
    await assert.rejects(transcribe(Buffer.alloc(0), "audio/webm", "hi-IN"));
    globalThis.fetch = async () => {
      throw Error("test-not-real");
    };
    await assert.rejects(
      transcribe(audio, "audio/webm", "en-IN"),
      (error: Error) => !error.message.includes("test-not-real"),
    );
  } finally {
    process.env = old;
    globalThis.fetch = fetchImpl;
  }
});
test("English and Hindi synthesis fix streaming WAV lengths and reject oversized input", async (t) => {
  const { speak } = await import("../../src/services/voice.ts");
  const { spawnSync } = await import("node:child_process");
  if (
    spawnSync("espeak-ng", ["--version"], { windowsHide: true }).status !== 0
  ) {
    t.skip("eSpeak NG unavailable");
    return;
  }
  for (const lang of ["hi-IN", "en-IN"] as const) {
    const wav = await speak(
      lang === "hi-IN" ? "क्या खाना चाहेंगे?" : "Which dish would you like?",
      lang,
    );
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    assert.equal(wav.readUInt32LE(40), wav.length - 44);
    assert.ok(wav.length > 5000);
  }
  await assert.rejects(speak("X".repeat(1501), "en-IN"));
});

test("a spoken exclusion before the price cannot hide a budget exception", async () => {
  for (const text of [
    "मुझे कुछ तीखा शाकाहारी खाना चाहिए, बिना मूंगफली, 300 रुपये से कम में",
    "mujhe kuch teekha veg chahiye, bina moongfali, under 300",
  ]) {
    const f = liveCart();
    const first = await f.say(text);
    assert.equal(first.preview?.request_budget, 300);
    assert.equal(first.preview.budget_exclusive, true);
    assert.ok(f.state.constraints.exclude.includes("peanut"));
    const two = await f.say("दो कर दो");
    assert.equal(two.kind, "budget");
    assert.match(two.text, /₹300/);
    assert.match(two.text, /₹1000/);
    assert.match(two.text, /बजट/);
    assert.equal((await f.say("थोड़ा कम तीखा")).kind, "budget");
    assert.equal((await f.say("नहीं")).kind, "declined");
    assert.equal(f.user.orders?.length ?? 0, 0);
  }
});
