import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, type Page } from "playwright";
const url = process.env.BASE_URL || "http://127.0.0.1:4181";
const launch = () =>
  chromium.launch({
    channel:
      process.env.BROWSER_CHANNEL ||
      (process.platform === "win32" ? "chrome" : undefined),
  });
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function fits(p: Page) {
  assert.equal(
    await p.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    true,
  );
}
test(
  "desktop signup, discovery, direct edits, streamed chat approval, order history, token management and mobile login",
  { timeout: 120000 },
  async () => {
    const browser = await launch();
    try {
      const p = await browser.newPage({
        viewport: { width: 1440, height: 900 },
      });
      const errors: string[] = [];
      p.on("pageerror", (err) => errors.push(err.message));
      p.setDefaultTimeout(15000);
      const email = randomUUID() + "@example.org",
        password = randomUUID();
      await p.goto(url);
      await p.getByLabel("First name").fill("Nila");
      await p.getByLabel("Email").fill(email);
      await p.getByLabel("Password").fill(password);
      await button(p, "Continue →").click();
      await p.getByLabel("Delivery address").fill("Lake Road");
      await p.getByLabel("Budget per order").fill("2000");
      await p.getByLabel("Peanut").check();
      await button(p, "Create account").click();
      await p.getByText("What are you craving?").waitFor();
      await fits(p);
      await button(p, "Discover").click();
      await p.getByLabel("Open now").check();
      await button(p, "Search").click();
      await p.locator(".restaurant").first().click();
      await button(p, "Add").first().click();
      await p.locator("aside .qty").waitFor();
      await p.locator("aside .qty button").last().click();
      await p.locator("aside .qty").filter({ hasText: "2" }).waitFor();
      await p.locator("aside .qty button").first().click();
      await p.locator("aside .qty").filter({ hasText: "1" }).waitFor();
      await button(p, "Preview order →").click();
      await button(p, "Confirm order").waitFor();
      await p.locator(".trace>summary").first().click();
      await p
        .locator(".trace details summary")
        .filter({ hasText: "preview_order" })
        .waitFor();
      const stale = await p.request.post(url + "/api/chat", {
        data: { message: "yes", expected_confirmation_id: randomUUID() },
      });
      assert.equal(stale.status(), 409);
      const orderList = await p.request.get(url + "/api/orders");
      assert.deepEqual((await orderList.json()).orders, []);
      await button(p, "Confirm order").click();
      await p
        .locator(".liveOrder")
        .filter({ hasText: /Placed · \d+ min/ })
        .waitFor();
      await button(p, "Track in Orders").click();
      await p.getByText("Delivery timeline").first().waitFor();
      await button(p, "Profile and settings").click();
      await button(p, "Create token").click();
      await button(p, "Copy token").waitFor();
      await button(p, "Revoke").click();
      await p.locator("dialog .primary").click();
      await button(p, "Revoke").waitFor({ state: "detached" });
      await button(p, "Sign out").click();
      await p.setViewportSize({ width: 375, height: 812 });
      await p.getByLabel("Email").fill(email);
      await p.getByLabel("Password").fill(password);
      await button(p, "Sign in").click();
      await p.getByLabel("Message Genie").fill("something nice");
      await button(p, "Send message").click();
      await p
        .locator(".reply .message")
        .last()
        .filter({ hasText: "?" })
        .waitFor();
      await fits(p);
      await button(p, "Cart").click();
      await p.locator("#page .empty").waitFor();
      await button(p, "Orders").click();
      await p.getByText("Delivery timeline").first().waitFor();
      await fits(p);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  },
);

test("a paneer swap must not mutate a dosa cart or leave an approval pending", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const signup = await page.request.post(url + "/api/signup", {
      data: {
        email: randomUUID() + "@example.org",
        password: randomUUID(),
        name: "Tester",
        city: "Bengaluru",
        diet: "veg",
        allergens: ["peanut"],
        budget: 5000,
        address: "Lake Road",
      },
    });
    assert.ok(signup.ok());
    await page.goto(url);
    const say = async (text: string) => {
      const input = page.getByLabel("Message Genie");
      await input.fill(text);
      const done = page.waitForResponse(
        (r) => r.url() === url + "/api/chat" && r.request().method() === "POST",
      );
      await button(page, "Send message").click();
      const response = await done;
      assert.equal(response.status(), 200);
      const reply = JSON.parse(
        (await response.text()).trim().split("\n").at(-1)!,
      ).final;
      await page
        .locator(".reply .message")
        .last()
        .filter({ hasText: reply.text })
        .waitFor();
      return reply;
    };
    await say(
      "something spicy under ₹300 in 30 minutes, no peanuts, vegetarian",
    );
    await say("make it two");
    const cart = async () =>
      await (await page.request.get(url + "/api/cart")).json();
    const first = await cart();
    assert.match(first.items[0].name, /dosa/i);
    assert.equal(first.items[0].quantity, 2);
    const r = await say("swap the paneer for something less spicy");
    assert.equal(r.kind, "clarify");
    assert.deepEqual(
      r.trace.map((x: any) => x.tool),
      ["view_cart"],
    );
    assert.deepEqual(await cart(), first);
    assert.match(await page.locator("aside").innerText(), /dosa/i);
    await say("yes");
    assert.deepEqual(
      (await (await page.request.get(url + "/api/orders")).json()).orders,
      [],
    );
  } finally {
    await browser.close();
  }
});

test("MCP exception needs a signed-in customer review of the exact cart", async () => {
  const { connect } = await import("../../src/mcp/mcp.ts");
  const browser = await launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    p.setDefaultTimeout(8000);
    const signup = await p.request.post(url + "/api/signup", {
      data: {
        email: randomUUID() + "@example.org",
        password: randomUUID(),
        name: "Tester",
        city: "Bengaluru",
        diet: "veg",
        allergens: ["peanut"],
        budget: 1000,
        address: "Test address",
      },
    });
    assert.ok(signup.ok());
    const { token } = await (
      await p.request.post(url + "/api/tokens", { data: {} })
    ).json();
    const client = await connect(url, token);
    try {
      assert.match(
        client.getInstructions() ?? "",
        /Never infer placement consent/,
      );
      const call = async (name: string, args: any = {}, err?: string) => {
        const r: any = await client.callTool({ name, arguments: args });
        if (err) {
          assert.ok(r.isError);
          assert.equal(JSON.parse(r.content[0].text).code, err);
          return;
        }
        assert.ok(!r.isError, name + " " + r.content[0].text);
        return r.structuredContent;
      };
      const first = await call("add_to_cart", {
        dish_id: "D2114",
        quantity: 1,
        budget: 300,
        budget_exclusive: true,
      });
      assert.equal(first.checkout_action, "preview");
      assert.equal(first.profile_budget, 1000);
      assert.equal(first.total, 272);
      const initial = await call("preview_order");
      assert.equal(initial.requires_website_approval, false);
      const two = await call("add_to_cart", {
        dish_id: "D2114",
        quantity: 2,
        mode: "set",
      });
      assert.equal(two.checkout_action, "ask_budget");
      assert.match(two.next_step, /₹244/);
      await call("preview_order", {}, "OVER_BUDGET");
      const swap = {
        dish_id: "D2118",
        swap_dish_id: "D2114",
        expected_version: two.version,
        mode: "set",
        quantity: 2,
      };
      const cart = await call("add_to_cart", swap);
      assert.equal(cart.version, two.version + 1);
      assert.deepEqual(
        cart.items.map((x: any) => [x.id, x.quantity, x.spice_level]),
        [["D2118", 2, 2]],
      );
      assert.equal(cart.total, 544);
      assert.equal(cart.request_budget, 300);
      assert.equal(cart.over_profile_budget, false);
      await call("add_to_cart", swap, "CART_CHANGED");
      await call(
        "place_order",
        { confirmation_id: initial.confirmation_id },
        "CART_CHANGED",
      );
      await call("preview_order", { budget: 1000 }, "BUDGET_CHANGED");
      await call(
        "add_to_cart",
        { dish_id: "D2118", quantity: 2, mode: "set", budget: 1000 },
        "BUDGET_CHANGED",
      );
      const preview = await call("preview_order", { accept_over_budget: true });
      assert.equal(preview.requires_website_approval, true);
      assert.equal(preview.checkout_action, "wait_for_website");
      const current = await call("view_cart");
      assert.equal(current.website_approval, "pending");
      assert.equal(current.checkout_action, "wait_for_website");
      assert.equal(current.confirmation_id, undefined);
      const args = { confirmation_id: preview.confirmation_id };
      await call("place_order", args, "WEBSITE_APPROVAL_REQUIRED");
      const forged = await fetch(url + "/api/cart/approval", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({ ...args, approve: true }),
      });
      assert.equal(forged.status, 403);
      assert.ok(forged.headers.get("x-request-id"));
      await p.goto(url);
      const cartPanel = p.locator("aside");
      await cartPanel.getByText("Request under ₹300").waitFor();
      await cartPanel.getByText("Saved budget ₹1,000").waitFor();
      await cartPanel.getByRole("button", { name: "Approve ₹544" }).click();
      await p.locator("dialog .primary").click();
      await cartPanel.getByText(/Approved. Confirm placement/).waitFor();
      const orders = async () =>
        (await (await p.request.get(url + "/api/orders")).json()).orders;
      assert.equal((await orders()).length, 0);
      const reviewed = await call("view_cart");
      assert.equal(reviewed.website_approval, "approved");
      assert.equal(reviewed.checkout_action, "ask_confirmation");
      const repeated = await call("preview_order", {
        accept_over_budget: true,
      });
      assert.equal(repeated.confirmation_id, preview.confirmation_id);
      assert.equal(repeated.expires_at, preview.expires_at);
      assert.equal(repeated.website_approval, "approved");
      assert.equal(repeated.requires_website_approval, false);
      const placed = await call("place_order", args);
      assert.equal(placed.status, "PLACED");
      assert.equal((await orders()).length, 1);
      await call("place_order", args, "CONFIRMATION_INVALID");
      const empty = await call("view_cart");
      assert.equal(empty.checkout_action, "empty");
      assert.equal(empty.budget, 1000);
      assert.equal(empty.request_budget, null);
    } finally {
      await client.close();
    }
  } finally {
    await browser.close();
  }
});

test("Hinglish dictation stays editable, playback works and spoken approval needs a tap", async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 360, height: 800 },
    });
    page.setDefaultTimeout(5000);

    await page.addInitScript(`
      class Recognition {
        lang = "";


        start() {
          document.body.dataset.heard = this.lang;
          this.onresult?.({
            results: [
              [
                {
                  transcript:
                    document.body.dataset.words ||
                    "तीखा शाकाहारी खाना 300 रुपये में बिना मूंगफली",
                },
              ],
            ],
          });
          this.onend?.();
        }
      }
      Object.assign(window, { SpeechRecognition: Recognition });`);
    const signup = await page.request.post(url + "/api/signup", {
      data: {
        email: randomUUID() + "@example.org",
        password: randomUUID(),
        name: "Tester",
        city: "Bengaluru",
        diet: "veg",
        allergens: ["peanut"],
        budget: 5000,
        address: "Lake Road",
      },
    });
    assert.ok(signup.ok());
    await page.goto(url);

    const language = page.getByLabel("Voice language");
    assert.equal(await language.inputValue(), "en-IN");
    await language.selectOption("hi-IN");
    async function dictate() {
      await button(page, "Dictate a message").click();
      await button(page, "Start").click();
      await page.waitForFunction(
        () =>
          document.querySelector<HTMLInputElement>(
            '[aria-label="Message Genie"]',
          )?.value,
      );
    }
    await dictate();
    assert.equal(
      await page.locator("body").getAttribute("data-heard"),
      "hi-IN",
    );
    assert.match(await page.getByLabel("Message Genie").inputValue(), /मूंगफली/);
    assert.equal(await page.locator(".reply").count(), 0);
    await button(page, "Send message").click();
    await button(page, "Confirm order").waitFor();
    await fits(page);
    const response = page.waitForResponse((r) =>
      r.url().endsWith("/voice/speak"),
    );
    await button(page, "Read aloud").click();
    const wav = await (await response).body();
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    assert.ok(wav.length > 10000);
    await page.evaluate(() => (document.body.dataset.words = "हाँ"));
    await dictate();
    await button(page, "Send message").click();
    await page.locator("dialog[open]").waitFor();
    await page.keyboard.press("Escape");
    assert.equal(
      (await (await page.request.get(url + "/api/orders")).json()).orders
        .length,
      0,
    );
  } finally {
    await browser.close();
  }
});
