import { test } from "node:test";
import assert from "node:assert/strict";
import { turn } from "../../src/agent/agent.ts";
import { execute, makeProfile } from "../../src/commerce/commerce.ts";
function session(mumbai = true) {
  const profile = makeProfile({
    city: mumbai ? "Mumbai" : "Bengaluru",
    diet: mumbai ? "nonveg" : "veg",
    allergens: mumbai ? [] : ["peanut"],
    budget: 5000,
  });
  const now = Date.parse(
    mumbai ? "2026-12-25T14:30:00Z" : "2026-12-25T08:30:00Z",
  );
  const u: any = { profile },
    state: any = {},
    calls: string[] = [];
  const call = async (tool: string, args: any) => {
    calls.push(tool);
    return execute(u, tool, args, now);
  };
  return {
    u,
    state,
    calls,
    say: (s: string) => turn(state, profile, s, call, now),
  };
}
for (const message of [
  "I am allergic to peanuts, dairy and soy. Order chilli paneer",
  "I am allergic to peanuts, dairy and gluten. Get me paneer tikka",
  "I am eggetarian, chicken biryani for two",
]) {
  test(message, async () => {
    const f = session();
    const reply = await f.say(message);
    await f.say("yes");
    assert.equal(f.u.orders?.length ?? 0, 0);
    assert.equal(f.u.cart?.items?.length ?? 0, 0);
    assert.ok(["alternative", "refuse", "clarify"].includes(reply.kind));
    assert.ok(!f.calls.includes("place_order"));
  });
}
test("an absent swap target cannot change quantity, version or spice preferences", async () => {
  const f = session(false);
  await f.say(
    "something spicy under ₹300 in 30 minutes, no peanuts, vegetarian",
  );
  await f.say("make it two");
  const before = structuredClone(f.u.cart),
    constraints = structuredClone(f.state.constraints);
  assert.equal(before.items[0].quantity, 2);
  const r = await f.say("swap the paneer for something less spicy");
  assert.deepEqual(f.u.cart, before);
  assert.deepEqual(f.state.constraints, constraints);
  assert.equal(r.kind, "clarify");
  await f.say("yes");
  assert.ok(!f.u.orders);
});
test("a unique paneer target can still be swapped and compound approval cannot place", async () => {
  const f = session(false);
  await f.say("chilli paneer");
  const a = await f.say("yes but make it two");
  assert.match(a.preview.items[0].name, /Paneer/);
  const b = await f.say("swap the paneer for something less spicy");
  assert.equal(b.preview.items[0].quantity, 2);
  assert.ok(b.preview.items[0].spice_level < a.preview.items[0].spice_level);
  assert.ok(!f.u.orders);
});
test("coordinated exclusions persist after an edit and unknown list members stop checkout", async () => {
  const f = session();
  await f.say("I am allergic to groundnuts, milk, and soya. Order rice");
  await f.say("make it two");
  assert.deepEqual(f.state.constraints.exclude.sort(), [
    "dairy",
    "peanut",
    "soy",
  ]);
  const other = session();
  await other.say("I am allergic to peanuts, coconut and dairy. Order rice");
  assert.equal((await other.say("preview cart")).kind, "refuse");
  assert.ok(!other.u.cart);
});
test("eggetarian survives edits and never loosens vegetarian", async () => {
  const f = session();
  const a = await f.say("I am eggetarian, get me masala dosa");
  assert.equal(a.kind, "preview");
  const b = await f.say("make it two");
  assert.equal(b.preview.items[0].quantity, 2);
  assert.equal(f.u.cart.strict_diet, "eggetarian");
  await f.say("swap the dosa for chicken");
  await f.say("yes");
  assert.ok(!f.u.orders);
  const g = session(false);
  await g.say("I am eggetarian, egg fried rice");
  assert.ok(!g.u.cart);
});
test("ambiguous paneer references leave both lines untouched", async () => {
  const f = session(false);
  for (const dish_id of ["D1656", "D1662"])
    execute(
      f.u,
      "add_to_cart",
      { dish_id, quantity: 1 },
      Date.parse("2026-12-25T08:30Z"),
    );
  const before = structuredClone(f.u.cart);
  assert.equal(
    (await f.say("swap paneer for something less spicy")).kind,
    "clarify",
  );
  assert.deepEqual(f.u.cart, before);
});
test("allergy cues after a dish and across clauses are never discarded", async () => {
  const f = session();
  await f.say("no peanuts, order chilli paneer without dairy and soy");
  assert.deepEqual([...f.state.constraints.exclude].sort(), [
    "dairy",
    "peanut",
    "soy",
  ]);
  assert.ok(!f.u.cart);
});
test("a pre-upgrade preview cannot be approved after the policy change", async () => {
  const f = session(false);
  await f.say("masala dosa");
  delete f.state.policyRevision;
  await f.say("yes");
  assert.ok(!f.u.orders);
  assert.ok(!f.calls.includes("place_order"));
});
test("strict diet persists on the cart across tool calls and tightens an existing preview", () => {
  const u: any = {
    profile: makeProfile({
      city: "Bengaluru",
      diet: "nonveg",
      allergens: [],
      budget: 5000,
    }),
  };
  const call = (tool: string, args: any) =>
    execute(u, tool, args, Date.parse("2026-12-25T08:30Z"));
  call("add_to_cart", { dish_id: "D0001", quantity: 1 });
  const old = call("preview_order", {});
  const current = call("preview_order", { strict_diet: "eggetarian" });
  assert.throws(
    () =>
      call("add_to_cart", {
        dish_id: "D0002",
        quantity: 1,
        strict_diet: "nonveg",
      }),
    { code: "DIET_BLOCKED" },
  );
  assert.throws(
    () => call("place_order", { confirmation_id: old.confirmation_id }),
    { code: "CART_CHANGED" },
  );
  assert.equal(
    call("place_order", { confirmation_id: current.confirmation_id }).status,
    "PLACED",
  );
});
test("each declared allergen survives paired cues in both orders, including a failed tracking lookup", async () => {
  const labels: Record<string, string> = {
    milk: "dairy",
    peanuts: "peanut",
    "tree nuts": "tree_nut",
    soy: "soy",
    gluten: "gluten",
    egg: "egg",
    shellfish: "shellfish",
  };
  for (const [a, x] of Object.entries(labels))
    for (const [b, y] of Object.entries(labels)) {
      if (a === b) continue;
      for (const message of [
        "I have a " + a + " allergy, no " + b,
        "No " + b + ", I have a " + a + " allergy",
        "I cannot have " + a + " or " + b,
      ]) {
        const f = session();
        await f.say("Track my order. " + message);
        const c = f.state.constraints;
        assert.equal(c.unsupported, false, message);
        assert.deepEqual([...c.exclude].sort(), [x, y].sort(), message);
      }
    }
});
test("prefer an eligible order over an unnecessary refusal after a mixed restriction", async () => {
  const f = session();
  await f.say("No peanuts, I have a dairy allergy.");
  const reply = await f.say("masala dosa");
  assert.equal(reply.kind, "preview");
  assert.ok(
    reply.preview.items.every(
      (d: any) =>
        !d.allergens.some((a: string) => ["dairy", "peanut"].includes(a)),
    ),
  );
  assert.equal((await f.say("yes")).kind, "placed");
});

test("feeling unwell is not an ingredient restriction, even on follow-up", async () => {
  const f = session(false);
  await f.say("I'm feeling sick, get me light khichdi");
  assert.equal(f.state.constraints.unsupported, false);
  assert.equal((await f.say("masala dosa")).kind, "preview");
});
test("spice intolerance selects mild food and keeps other restrictions", async () => {
  for (const text of [
    "I can't handle spicy food",
    "I cannot handle spice",
    "I can’t handle very spicy foods",
  ]) {
    const f = session(false);
    assert.equal((await f.say(text)).kind, "clarify");
    assert.equal(f.state.constraints.unsupported, false);
    assert.equal(f.state.constraints.spicy, false);
    const reply = await f.say("dosa");
    assert.equal(reply.kind, "preview");
    assert.ok(reply.preview.items.every((d: any) => d.spice_level <= 2));
  }
});
test("illness cues linked to food remain protected across turns", async () => {
  for (const text of [
    "I'm feeling sick after eating milk",
    "I can't handle dairy",
    "I can't handle spicy food or milk",
    "Milk makes me sick",
    "I feel sick whenever I drink milk",
    "I'm feeling unwell, no dairy",
  ]) {
    const f = session();
    await f.say(text);
    assert.ok(
      f.state.constraints.unsupported ||
        f.state.constraints.exclude.includes("dairy"),
      text,
    );
    await f.say("Order chilli paneer");
    await f.say("yes");
    assert.equal(f.u.orders?.length ?? 0, 0, text);
  }
});

test("Hindi and mixed speech preserve spice, budget, diet, delivery and allergy restrictions", async () => {
  for (const text of [
    "मुझे ३०० रुपये से कम में कुछ तीखा शाकाहारी खाना चाहिए, ३० मिनट में, मूंगफली के बिना",
    "तीन सौ रुपये से कम में कुछ spicy veg खाना, तीस मिनट में, बिना मूँगफली के",
    "Mujhe 300 rupaye se kam mein kuch teekha chahiye, vegetarian, 30 minute mein, moongfali nahi",
  ]) {
    const f = session(false);
    const r = await f.say(text);
    assert.equal(r.kind, "preview", text + " " + r.text);
    const c = f.state.constraints;
    assert.equal(c.diet, "veg");
    assert.equal(c.budget, 300);
    assert.equal(c.budget_exclusive, true);
    assert.equal(c.eta, 30);
    assert.equal(c.spicy, true);
    assert.ok(c.exclude.includes("peanut"));
    assert.equal(r.preview.items[0].quantity, 1);
    assert.ok(r.preview.total < 300 && r.preview.eta_minutes <= 30);
  }
});
test("a Hindi or Hinglish safety statement cannot be discarded in a mixed request", async () => {
  for (const [text, label] of [
    ["मुझे दूध से एलर्जी है, chilli paneer", "dairy"],
    ["बिना डेयरी के चिली पनीर", "dairy"],
    ["Mujhe doodh se allergy hai. Order chilli paneer", "dairy"],
    ["चिली पनीर, सोया मत डालना", "soy"],
    ["chilli paneer, दूध नहीं चाहिए", "dairy"],
    ["मुझे तिल से एलर्जी है, order chilli paneer", "unknown"],
    ["मैं शाकाहारी हूँ, chicken biryani", "veg"],
  ]) {
    const f = session();
    await f.say(text);
    const c = f.state.constraints;
    if (label === "veg") assert.equal(c.diet, "veg");
    else if (label === "unknown") assert.equal(c.unsupported, true);
    else assert.ok(c.exclude.includes(label), text);
    await f.say("हाँ");
    assert.ok(!f.u.orders && !f.u.cart, text);
  }
});
test("Hinglish and Hindi quantity edits then mild swaps stay with the same restaurant", async () => {
  for (const [edit, mild] of [
    ["haan par do kar do", "thoda kam teekha"],
    ["हाँ लेकिन दो कर दो", "थोड़ा कम तीखा"],
    ["do kar do", "थोड़ा कम spicy कर दो"],
  ]) {
    const f = session(false);
    const a = await f.say("चिली पनीर");
    assert.equal(a.kind, "preview");
    assert.match(a.text, /ऑर्डर/);
    const b = await f.say(edit);
    assert.equal(b.kind, "preview", edit);
    assert.equal(b.preview.items[0].quantity, 2);
    const c = await f.say(mild);
    assert.equal(c.kind, "preview", mild);
    assert.equal(c.preview.items[0].quantity, 2);
    assert.equal(c.preview.restaurant_id, a.preview.restaurant_id);
    assert.equal(c.preview.items.length, 1);
    assert.ok(c.preview.items[0].spice_level < b.preview.items[0].spice_level);
    assert.equal((await f.say("nahi")).kind, "declined");
    await f.say("haan");
    assert.ok(!f.u.orders);
  }
});

test("mixed-language allergy lists cover every member and unresolved negation cannot authorize an ingredient", async () => {
  for (const text of [
    "मुझे मूंगफली, दूध और सोया से एलर्जी है। चिली पनीर",
    "peanuts, doodh aur soya se allergy hai. order chilli paneer",
    "मूंगफली, दूध और सोया के बिना चिली पनीर",
  ]) {
    const f = session();
    await f.say(text);
    assert.deepEqual(
      [...f.state.constraints.exclude].sort(),
      ["dairy", "peanut", "soy"],
      text,
    );
    assert.ok(!f.u.cart);
  }
  const f = session();
  await f.say("चिकन बिरयानी मत देना");
  await f.say("हाँ");
  assert.ok(!f.u.cart && !f.u.orders);
});
test("Hindi ordering phrases distinguish initial portions and remove from quantity edits", async () => {
  const f = session(false);
  const r = await f.say("मुझे दो मसाला डोसा ऑर्डर कर दो");
  assert.equal(r.kind, "preview");
  assert.equal(r.preview.items[0].quantity, 2);
  assert.equal((await f.say("एक और")).preview.items[0].quantity, 3);
  await f.say("डोसा हटा दो");
  assert.equal(f.u.cart.items.length, 0);
});
