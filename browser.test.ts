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
