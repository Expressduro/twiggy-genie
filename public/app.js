import { silence, dictation, readReply } from "./voice.js";
const $ = (s) => document.querySelector(s);
const page = $("#page"),
  tray = $("aside"),
  auth = $("#auth"),
  app = $("#app");
const dietNames = {
  veg: "Vegetarian",
  nonveg: "Non-vegetarian",
  eggetarian: "Eggetarian",
  jain: "Jain",
};
const allergens = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
];
const cities = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const cuisines = [
  "South Indian",
  "Chinese",
  "Biryani",
  "Street Food",
  "Healthy",
  "Desserts",
  "North Indian",
  "Seafood",
];
const rs = (n) => "₹" + Number(n).toLocaleString("en-IN");
const stamp = (at) =>
  new Date(at).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }) + " IST";
const label = (s) =>
  s
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (s) => s.toUpperCase());
let profile,
  cart,
  messages,
  view,
  pending = false,
  failedDraft = "",
  muted = false,
  timer,
  epoch = 0,
  filters = {},
  groupLink = null;
const sessionEvents = new BroadcastChannel("twiggy-session");
sessionEvents.onmessage = () => location.reload();
// All service and user strings are inserted as plain text.
function el(tag, cls = "", ...parts) {
  const x = document.createElement(tag);
  if (cls) x.className = cls;
  x.append(...parts.filter((v) => v != null));
  return x;
}
const row = (...a) => el("div", "row", ...a);
const col = (...a) => el("div", "col", ...a);
const title = (t) => el("h2", "", t);
const note = (t) => el("p", "muted", t);
const badge = (t) => el("span", "badge", t);
const eyebrow = (t) => el("div", "label", t);
const heading = (t, aux) => el("div", "row heading", title(t), aux);
const paths = {
  Genie: "M11 2Q11 12 2 13Q11 14 11 22Q12 14 21 13Q12 12 11 2Z M19 2v6m-3-3h6",
  Discover: "M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0",
  Orders: "M5 21V3l3 2 4-2 4 2 3-2v18l-3-2-4 2-4-2-3 2ZM9 10h6m-6 4h4",
  Cart: "M3 7h18l-2 14H5L3 7ZM8 10V6a4 4 0 0 1 8 0v4",
  pin: "M12 22S4 15 4 9a8 8 0 0 1 16 0c0 6-8 13-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  send: "M12 20V4M5 11l7-7 7 7",
  voice: "M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0V5ZM5 10a7 7 0 0 0 14 0M12 17v5",
};
function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(s.namespaceURI, "path");
  p.setAttribute("d", paths[name]);
  s.append(p);
  return s;
}
function alertUser(err) {
  const t = $("#toast");
  t.textContent = err.message
    ? [err.message, err.hint].filter(Boolean).join(" ")
    : String(err);
  t.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => (t.hidden = true), 5600);
}
function btn(content, fn, cls = "secondary") {
  const b = el("button", cls, content);
  b.type = "button";
  b.onclick = async () => {
    b.disabled = true;
    try {
      await fn();
    } catch (e) {
      alertUser(e);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
function ask(question, description, yes) {
  const d = $("dialog");
  $("#question").textContent = question;
  $("dialog p").textContent = description;
  $("dialog .primary").textContent = yes;
  d.returnValue = "";
  d.showModal();
  return new Promise(
    (resolve) => (d.onclose = () => resolve(d.returnValue === "yes")),
  );
}
function form(action, cls = "form") {
  const f = el("form", cls);
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (f.dataset.busy) return;
    f.dataset.busy = "true";
    const submit = f.querySelector("[type=submit]");
    if (submit) submit.disabled = true;
    try {
      await action(Object.fromEntries(new FormData(f)), f);
    } catch (err) {
      alertUser(err);
    } finally {
      delete f.dataset.busy;
      if (submit) submit.disabled = false;
    }
  };
  return f;
}
function submit(text) {
  const b = el("button", "primary", text);
  b.type = "submit";
  return b;
}
function input(name, type, value = "", opts = {}) {
  return Object.assign(
    el("input"),
    { name, type, value, required: true },
    opts,
  );
}
const field = (name, control) => el("label", "field", name, control);
function select(name, values, initial, placeholder) {
  const x = el("select");
  x.name = name;
  x.required = !placeholder;
  if (placeholder) x.add(new Option(placeholder, ""));
  for (const value of values)
    x.add(new Option(dietNames[value] ?? value, value));
  if (initial != null) x.value = initial;
  return x;
}
async function api(route, body, method = body ? "POST" : "GET", stream) {
  const headers = {
    Accept: stream ? "application/x-ndjson" : "application/json",
  };
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch("/api/" + route, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) {
    if (res.status === 401 && profile) {
      leave();
    }
    const err = await res
      .json()
      .catch(() => ({ message: "Request failed (" + res.status + ")" }));
    throw Object.assign(
      new Error(err.message || err.code || "Request failed"),
      err,
    );
  }
  if (stream && res.headers.get("Content-Type")?.includes("ndjson")) {
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = "",
      final;
    while (true) {
      const { value, done } = await reader.read();
      const lines = (rest + (value || "")).split("\n");
      if (!done) rest = lines.pop();
      for (const line of lines.filter((l) => l.trim())) {
        const data = JSON.parse(line);
        if (data.final) final = data.final;
        else if (data.code) throw Object.assign(new Error(data.message), data);
        else stream(data);
      }
      if (done) break;
    }
    if (!final)
      throw Error("Chat interrupted. Check Orders before submitting again.");
    return final;
  }
  return res.status === 204 ? {} : res.json();
}
function preferences(f, p = {}) {
  const city = select("city", cities, p.city);
  f.append(
    el(
      "div",
      "pair",
      field("City", city),
      field("Diet", select("diet", Object.keys(dietNames), p.diet)),
    ),
    field(
      "Delivery address",
      input("address", "text", p.address, {
        placeholder: "Flat, street and locality",
        maxLength: 160,
        minLength: 3,
      }),
    ),
    field(
      "Budget per order (₹)",
      input("budget", "number", p.budget ?? 500, { min: 1, max: 100000 }),
    ),
  );
  const group = el("fieldset", "", el("legend", "", "Allergens to avoid"));
  for (const a of allergens) {
    group.append(
      el(
        "label",
        "check",
        input("allergens", "checkbox", a, {
          required: false,
          checked: p.allergens?.includes(a) ?? false,
        }),
        label(a),
      ),
    );
  }
  f.append(group);
  if (p.city) {
    const coords = ["lat", "lng"].map((k) =>
      input(k, "number", p[k], {
        required: false,
        step: "any",
        min: k === "lat" ? -90 : -180,
        max: k === "lat" ? 90 : 180,
      }),
    );
    f.append(
      el(
        "details",
        "",
        el("summary", "", "Delivery coordinates"),
        note("Leave both blank to use your city centre for travel estimates."),
        el(
          "div",
          "pair",
          field("Latitude", coords[0]),
          field("Longitude", coords[1]),
        ),
      ),
    );
    city.onchange = () => coords.forEach((c) => (c.value = ""));
  }
}
function readProfile(v, f) {
  v.allergens = new FormData(f).getAll("allergens");
  v.budget = Number(v.budget);
  if (v.lat === "" && v.lng === "") {
    delete v.lat;
    delete v.lng;
  } else if (v.lat != null) {
    if (v.lat === "" || v.lng === "")
      throw Error("Enter both coordinates or clear both.");
    v.lat = Number(v.lat);
    v.lng = Number(v.lng);
  }
  return v;
}
function showEntry(mode = "create", saved = {}) {
  auth.hidden = false;
  app.hidden = true;
  const login = mode === "login",
    setup = mode === "setup";
  const f = form(async (v, f) => {
    if (mode === "create") {
      showEntry("setup", v);
      return;
    }
    await api(
      login ? "login" : "signup",
      login ? v : { ...saved, ...readProfile(v, f) },
    );
    sessionEvents.postMessage("signed-in");
    await enter();
  });
  f.append(
    eyebrow(
      setup
        ? "Step 2 / 2   ·   Preferences"
        : login
          ? "Your account"
          : "Step 1 / 2   ·   Account",
    ),
    title(
      setup
        ? "What works for you?"
        : login
          ? "Welcome back."
          : "Meet your Genie.",
    ),
    note(
      setup
        ? "Genie checks your choices against the menu before every order."
        : login
          ? "Sign in to pick up where you left off."
          : "Get personal recommendations, review your cart and confirm each order in chat.",
    ),
  );
  if (setup) {
    preferences(f);
    f.append(
      submit("Create account"),
      btn("← Back", () => showEntry("create", saved), "ghost"),
    );
  } else {
    if (!login)
      f.append(
        field(
          "First name",
          input("name", "text", saved.name, {
            autocomplete: "given-name",
            maxLength: 60,
            placeholder: "Your name",
          }),
        ),
      );
    f.append(
      field(
        "Email",
        input("email", "email", saved.email, {
          autocomplete: "email",
          placeholder: "you@example.com",
          maxLength: 254,
        }),
      ),
      field(
        "Password",
        input("password", "password", saved.password, {
          minLength: 10,
          maxLength: 128,
          autocomplete: login ? "current-password" : "new-password",
          placeholder: "At least 10 characters",
        }),
      ),
      submit(login ? "Sign in" : "Continue  →"),
      el(
        "div",
        "switch",
        login ? "New to Twiggy? " : "Already have an account? ",
        btn(
          login ? "Create an account" : "Sign in",
          () => showEntry(login ? "create" : "login"),
          "link",
        ),
      ),
    );
  }
  f.append(el("small", "muted", "Simulation only. No payments or deliveries."));
  $("#entry").replaceChildren(f);
}
function leave() {
  silence();
  epoch++;
  failedDraft = "";
  profile = null;
  cart = null;
  messages = [];
  filters = {};
  groupLink = null;
  view = null;
  page.replaceChildren();
  tray.replaceChildren();
  $("#account").replaceChildren();
  $("nav").replaceChildren();
  showEntry("login");
}
async function enter() {
  profile = await api("profile");
  auth.hidden = true;
  $("#entry").replaceChildren();
  app.hidden = false;
  await refresh();
  await go("Genie");
}
async function refresh() {
  const [c, h] = await Promise.all([api("cart"), api("chat")]);
  cart = c;
  messages = h.messages;
  drawTray();
}
function nav() {
  const account = $("#account");
  account.setAttribute("aria-label", "Profile and settings");
  account.replaceChildren(
    icon("pin"),
    el("span", "city", profile.city),
    el("span", "avatar", profile.name.slice(0, 1).toUpperCase()),
  );
  account.onclick = () => go("Profile").catch(alertUser);
  $("nav").replaceChildren(
    ...["Genie", "Discover", "Orders", "Cart"].map((key) => {
      const b = btn(icon(key), () => go(key), "nav " + key);
      b.append(key);
      if (key === "Cart" && cart?.items.length)
        b.append(badge(cart.items.reduce((a, x) => a + x.quantity, 0)));
      if (key === view) b.setAttribute("aria-current", "page");
      return b;
    }),
  );
}
let events, refreshChatOrders;
async function go(key) {
  silence();
  if (pending && key === "Profile")
    throw Error("Please wait for Genie to finish.");
  refreshChatOrders = undefined;
  events?.close();
  view = key;
  const id = ++epoch;
  nav();
  page.className = key;
  page.replaceChildren(el("div", "skeleton", "Loading…"));
  page.scrollTop = 0;
  try {
    if (key === "Genie") chat();
    if (key === "Profile") await settings(id);
    if (key === "Discover") await discover(id);
    if (key === "Orders") {
      await orders(id);
      if (id === epoch && window.EventSource) {
        events = new EventSource("/api/events");
        events.onmessage = () => {
          if (epoch === id && !document.hidden && !$("dialog").open)
            orders(id).catch(alertUser);
        };
      }
    }
    if (key === "Cart") {
      const latest = await api("cart");
      if (id !== epoch) return;
      cart = latest;
      drawTray();
    }
  } catch (e) {
    if (id === epoch)
      page.replaceChildren(
        note(e.message),
        btn("Try again", () => go(key)),
      );
    throw e;
  }
}
function profileSummary() {
  return el(
    "div",
    "tags",
    badge(dietNames[profile.diet]),
    badge(rs(profile.budget) + " budget"),
    ...profile.allergens.map((a) => badge("No " + label(a).toLowerCase())),
  );
}
async function settings(id) {
  const f = form(async (v, f) => {
    const updated = readProfile(v, f);
    if (
      (messages.length || cart.items.length) &&
      !(await ask(
        "Save new preferences?",
        "This resets your cart and chat so the new preferences apply to every item. Your order history stays.",
        "Save and reset",
      ))
    )
      return;
    await api("profile", updated, "PUT");
    groupLink = null;
    sessionEvents.postMessage("updated");
    profile = await api("profile");
    filters = {};
    await refresh();
    await go("Profile");
    alertUser("Preferences saved");
  });
  f.append(
    heading(
      "Your profile",
      btn(
        "Sign out",
        async () => {
          await api("logout", {});
          sessionEvents.postMessage("signed-out");
          leave();
        },
        "link",
      ),
    ),
    field("Name", input("name", "text", profile.name, { maxLength: 60 })),
  );
  preferences(f, profile);
  f.append(submit("Save changes"));
  const tokens = el("section", "form");
  const list = col(),
    secret = col();
  const reload = async () => {
    const data = await api("tokens");
    list.replaceChildren(
      ...data.tokens.map((t) =>
        row(
          col(
            el("strong", "", t.id.slice(0, 8)),
            note("Expires " + stamp(t.expires_at)),
          ),
          t.revoked_at
            ? badge("Revoked")
            : btn("Revoke", async () => {
                if (
                  !(await ask(
                    "Revoke this token?",
                    "Connected assistants using this token will lose access.",
                    "Revoke",
                  ))
                )
                  return;
                await api("tokens", { id: t.id }, "DELETE");
                secret.replaceChildren();
                await reload();
              }),
        ),
      ),
    );
  };
  tokens.append(
    title("Connect an assistant"),
    note(
      "Use a bearer token to connect an MCP client. Anyone holding it can access your cart and place simulated orders. Keep it private.",
    ),
    el("code", "", location.origin + "/mcp"),
    btn("Create token", async () => {
      const { token } = await api("tokens", {});
      secret.replaceChildren(
        note("Copy now. This value is shown once."),
        el("code", "", token),
        row(
          btn("Copy token", async () => {
            await navigator.clipboard.writeText(token);
            alertUser("Copied");
          }),
          btn("Hide", () => secret.replaceChildren(), "link"),
        ),
      );
      await reload();
    }),
    secret,
    list,
  );
  if (epoch === id) page.replaceChildren(f, tokens);
  await reload();
}
function lineItem(item, edit = false) {
  const controls = row();
  if (edit) {
    for (const n of [-1, 1]) {
      const b = btn(
        n > 0 ? "+" : "−",
        () => change(item.dish_id, item.quantity + n),
        "step",
      );
      b.disabled = pending || item.quantity + n > 100;
      b.setAttribute(
        "aria-label",
        (n > 0 ? "Increase " : "Decrease ") + item.name,
      );
      controls.append(b);
      if (n === -1) controls.append(String(item.quantity));
    }
    controls.className = "qty";
  }
  return el(
    "div",
    "row item",
    col(
      el("strong", "", item.name),
      note(
        item.quantity +
          " × " +
          rs(item.price) +
          (item.added_by ? " · Added by " + item.added_by : ""),
      ),
    ),
    edit ? controls : null,
    el("b", "", rs(item.price * item.quantity)),
  );
}
function invoice(c, edit = false) {
  return col(
    el("h3", "", c.restaurant_name),
    ...c.items.map((x) => lineItem(x, edit)),
    el("div", "row total", "Total", el("strong", "", rs(c.total))),
    note("Saved budget " + rs(c.profile_budget ?? profile.budget)),
    c.request_budget != null
      ? note(
          "Request " +
            (c.budget_exclusive ? "under " : "up to ") +
            rs(c.request_budget),
        )
      : null,
    c.over_budget || c.over_profile_budget
      ? el(
          "p",
          "warn",
          c.over_profile_budget
            ? "Above saved budget"
            : c.total > c.request_budget
              ? rs(c.total - c.request_budget) + " above request"
              : "Choose a total below " + rs(c.request_budget),
        )
      : null,
    ...(c.warnings || []).map((w) => el("p", "warn", w)),
    note([c.address ?? profile.address, c.eta_minutes + " min"].join(" · ")),
  );
}
function drawTray() {
  nav();
  function body() {
    const review = btn(
      "Preview order  →",
      () => send("preview cart"),
      "primary",
    );
    review.disabled = pending;
    const wrap = col(heading("Your cart", icon("Cart")));
    if (cart.items.length)
      wrap.append(
        invoice(cart, true),
        ...(cart.assistant_review
          ? []
          : [review, note("Review your order in chat before confirming.")]),
      );
    else
      wrap.append(
        el(
          "div",
          "empty",
          icon("Cart"),
          el("h3", "", "Your cart is empty"),
          note("Ask Genie for a suggestion or explore nearby menus."),
          btn("Explore menus", () => go("Discover")),
        ),
      );
    const approval = cart.assistant_review;
    if (approval) {
      const total = rs(cart.total);
      const decide = async (approve) => {
        if (
          approve &&
          !(await ask(
            "Approve " + total + "?",
            "Your linked assistant can place this order once. Return to the assistant to confirm placement.",
            "Approve " + total,
          ))
        )
          return;
        await api("cart/approval", {
          confirmation_id: approval.confirmation_id,
          approve,
        });
        cart = await api("cart");
        drawTray();
        alertUser(
          approve
            ? "Approved. Return to your assistant to confirm placement."
            : "Preview declined.",
        );
      };
      wrap.append(
        el(
          "div",
          "card",
          eyebrow("Assistant review"),
          note("Valid until " + stamp(approval.expires_at)),
          approval.approved
            ? col(
                note("Approved. Confirm placement with your assistant."),
                btn("Withdraw approval", () => decide(false), "link"),
              )
            : row(
                btn("Decline", () => decide(false)),
                btn("Approve " + total, () => decide(true), "primary"),
              ),
        ),
      );
      review.disabled = true;
    }
    wrap.append(
      el("div", "divider"),
      row(
        eyebrow("Group order"),
        groupLink
          ? btn(
              "Close link",
              async () => {
                await api("group", undefined, "DELETE");
                groupLink = null;
                drawTray();
                alertUser("Group order link closed");
              },
              "link",
            )
          : btn(
              "Share link",
              async () => {
                groupLink = await api("group", {});
                drawTray();
                alertUser("Group link ready for 2 hours");
              },
              "link",
            ),
      ),
      groupLink
        ? col(
            el("code", "", location.origin + "/?group=" + groupLink.token),
            row(
              btn("Copy link", async () => {
                await navigator.clipboard.writeText(
                  location.origin + "/?group=" + groupLink.token,
                );
                alertUser("Group link copied");
              }),
              note("Guests can only add safe items; only you confirm."),
            ),
          )
        : note(
            "Invite friends to add dishes while enforcing everyone’s rules.",
          ),
      el("div", "divider"),
      row(
        eyebrow("Preferences"),
        btn("Edit", () => go("Profile"), "link"),
      ),
      profileSummary(),
      note(
        "Based on listed ingredients. Check cross-contact risks with the kitchen.",
      ),
    );
    return wrap;
  }
  tray.replaceChildren(body());
  if (view === "Cart") page.replaceChildren(body());
}
async function change(dish_id, quantity, mode = "set") {
  if (pending) return;
  const payload = { dish_id, quantity, mode };
  try {
    cart = await api("cart", payload);
  } catch (e) {
    if (e.code !== "CART_CONFLICT") throw e;
    if (
      !(await ask(
        "Replace your cart?",
        "This item comes from another kitchen. All current items will be removed.",
        "Replace cart",
      ))
    )
      return;
    cart = await api("cart", { ...payload, replace_cart: true });
  }
  drawTray();
  if (mode === "add") alertUser("Added to cart · " + rs(cart.total));
  if (view === "Genie") chat();
}
function trace(rows) {
  const d = el(
    "details",
    "trace",
    el(
      "summary",
      "",
      rows.length + " tool call" + (rows.length === 1 ? "" : "s"),
    ),
  );
  rows.forEach((r) => {
    d.append(
      el(
        "details",
        "",
        el("summary", "", r.tool + " · " + r.ms + " ms"),
        el(
          "pre",
          "",
          JSON.stringify(
            { arguments: r.args, result: r.result, error: r.error },
            null,
            2,
          ),
        ),
      ),
    );
  });
  return d;
}
function liveOrderLabel(order) {
  const status = "Live · " + label(order.status);
  return ["DELIVERED", "CANCELLED"].includes(order.status)
    ? status
    : status + " · " + order.eta_minutes + " min";
}
function bubble(m, last) {
  if (m.role === "user") return el("div", "user", m.text);
  const node = el(
    "article",
    "reply",
    eyebrow("✦  Genie"),
    el("p", "message", m.text),
  );
  if (last && !pending) {
    const listen = btn(
      "Read aloud",
      () =>
        readReply(
          { ...m, text: node.querySelector(".message").textContent },
          listen,
          alertUser,
        ),
      "link",
    );
    node.append(listen);
  }
  if (m.trace?.length) node.append(trace(m.trace));
  if (m.preview) {
    const review = el(
      "div",
      "card",
      eyebrow("Order preview"),
      invoice(m.preview),
      note("Valid until " + stamp(m.preview.expires_at)),
    );
    if (m.preview.items.every((x) => x.veg_type && x.allergens)) {
      review.append(
        el(
          "details",
          "why",
          el("summary", "", "Why this pick?"),
          ...m.preview.items.map((x) =>
            note(
              x.name +
                " · " +
                label(x.veg_type) +
                (x.jain_friendly ? " · Jain" : "") +
                " · Spice " +
                x.spice_level +
                "/5 · " +
                x.eta_minutes +
                " min · " +
                (x.allergens.length
                  ? "Contains " + x.allergens.map(label).join(", ")
                  : "No listed allergens"),
            ),
          ),
        ),
      );
    }
    if (m.kind === "ack") review.classList.add("ack");
    if (last && !pending) {
      if (cart.version === m.preview.version && cart.items.length) {
        review.append(
          row(
            btn("Decline", () => send("no")),
            btn(
              m.kind === "ack"
                ? "Confirm " + rs(m.preview.total)
                : "Confirm order",
              () => send("yes"),
              "primary",
            ),
          ),
        );
      } else
        review.append(note("Your cart changed. Preview it again to confirm."));
    }
    node.append(review);
  }
  if (m.order) {
    const status = el("strong", "liveOrder", liveOrderLabel(m.order));
    status.dataset.kind = m.kind;
    status.dataset.order = m.order.order_id;
    status.setAttribute("role", "status");
    node.append(
      row(
        status,
        btn("Track in Orders", () => go("Orders")),
      ),
    );
  }
  if (last && !pending && !m.preview && m.choices?.length)
    node.append(
      el("div", "tags", ...m.choices.map((c) => btn(c, () => send(c)))),
    );
  return node;
}
function trackInChat() {
  refreshChatOrders = undefined;
  events?.close();
  const cards = Array.from(page.querySelectorAll(".liveOrder"));
  if (!cards.length || pending) return;
  const id = epoch;
  let seq = 0;
  const refresh = async () => {
    const ticket = ++seq;
    const { orders } = await api("orders");
    if (id !== epoch || ticket !== seq || !cards[0].isConnected) return;
    let active = false;
    for (const card of cards) {
      const order = orders.find((o) => o.order_id === card.dataset.order);
      if (!order) continue;
      const current = liveOrderLabel(order);
      if (card.textContent !== current) {
        const message = card.closest(".reply").querySelector(".message");
        if (
          card.dataset.kind === "placed" ||
          card.dataset.kind === "tracking"
        ) {
          const prefix =
            card.dataset.kind === "tracking"
              ? ""
              : message.textContent.startsWith("Order ho")
                ? "Order ho gaya! "
                : "Order placed. ";
          message.textContent =
            prefix +
            order.status +
            (order.eta_minutes > 0 ? " · " + order.eta_minutes + " min." : "");
        }
        card.textContent = current;
      }
      if (!["DELIVERED", "CANCELLED"].includes(order.status)) active = true;
    }
    if (!active) {
      events?.close();
      refreshChatOrders = undefined;
    }
  };
  refreshChatOrders = refresh;
  if (window.EventSource) {
    events = new EventSource("/api/events");
    events.onopen = events.onmessage = () => refresh().catch(alertUser);
  } else refresh().catch(alertUser);
}
function chat() {
  const reset = btn(
    "＋ New chat",
    async () => {
      if (
        !(await ask(
          "Start a new chat?",
          "This clears your conversation and temporary preferences. Your cart and profile stay.",
          "New chat",
        ))
      )
        return;
      await api("chat", undefined, "DELETE");
      messages = [];
      if (view === "Genie") chat();
    },
    "secondary",
  );
  reset.disabled = pending;
  const top = el(
    "div",
    "row top",
    el("strong", "", profile.city + "  /  Genie"),
    reset,
  );
  const list = el("div", "thread");
  list.setAttribute("role", "log");
  if (messages.length)
    list.append(
      ...messages.map((m, i) => bubble(m, i === messages.length - 1)),
    );
  else {
    const img = Object.assign(el("img"), {
      src: "/bowl.svg",
      alt: "",
      width: 220,
      height: 171,
    });
    const istHour = new Date(Date.now() + 330 * 60000).getUTCHours();
    const suggestions =
      istHour >= 10 && istHour < 12
        ? ["Masala dosa under ₹300", "Light Jain breakfast", "Order my usual"]
        : istHour >= 12 && istHour < 16
          ? ["Light Jain lunch", "Something spicy under ₹300", "Order my usual"]
          : istHour >= 16 && istHour < 19
            ? ["Dessert under ₹150", "Street food under ₹250", "Order my usual"]
            : [
                "Something spicy under ₹300",
                "Jain dinner",
                "Dessert under ₹150",
              ];
    list.append(
      el(
        "div",
        "welcome",
        img,
        eyebrow("Hello, " + profile.name),
        title("What are you craving?"),
        note("Tell me a dish, a budget or how soon you want to eat."),
        el("div", "tags", ...suggestions.map((c) => btn(c, () => send(c)))),
      ),
    );
  }
  if (pending) {
    const progress = el("div", "working", "✦  Checking your request…");
    const pause = btn(
      "Stop streaming",
      () => {
        muted = true;
        progress.replaceWith(
          note("Stream hidden. The request is still processing."),
        );
        pause.remove();
      },
      "link",
    );
    list.append(progress, pause);
  }
  const msg = input("message", "text", "", {
    placeholder: "Ask Genie about food or your order…",
    autocomplete: "off",
    maxLength: 1000,
  });
  msg.setAttribute("aria-label", "Message Genie");
  const f = form(async (v) => {
    if (msg.readOnly) return;
    if (
      msg.dataset.dictated &&
      messages.at(-1)?.preview &&
      !(await ask(
        "Send this transcript?",
        "“" +
          v.message +
          "” could confirm this order. Check the preview and wording carefully.",
        "Send transcript",
      ))
    )
      return;
    return send(v.message);
  }, "composer");
  const sendBtn = submit(icon("send"));
  sendBtn.setAttribute("aria-label", "Send message");
  sendBtn.disabled = msg.disabled = pending;
  if (failedDraft && !pending)
    list.append(
      btn(
        "Review before retry",
        () => {
          msg.value = failedDraft;
          msg.focus();
          failedDraft = "";
        },
        "link",
      ),
    );
  f.append(msg);
  const status = dictation({ msg, form: f, btn, el, ask, icon, pending });
  f.append(sendBtn);
  if (status) f.append(status);
  page.replaceChildren(
    top,
    list,
    f,
    el(
      "small",
      "muted disclaimer",
      "Simulated orders only · No payments or deliveries",
    ),
  );
  trackInChat();
  if (!pending)
    api("weather")
      .then(({ weather }) => {
        if (!weather || !top.isConnected) return;
        const source = el(
          "a",
          "muted",
          weather.temperature + "°C · " + label(weather.hint) + " · Open-Meteo",
        );
        source.href = "https://open-meteo.com/";
        source.target = "_blank";
        source.rel = "noopener noreferrer";
        top.firstChild.append(el("small", "row", source));
      })
      .catch(() => {});
  list.scrollTop = list.scrollHeight;
}
async function send(text) {
  text = text.trim();
  if (!text || pending) return;
  silence();
  failedDraft = "";
  muted = false;
  pending = true;
  const expected_confirmation_id = messages.at(-1)?.preview?.confirmation_id;
  const expected_kind = expected_confirmation_id
    ? messages.at(-1)?.kind
    : undefined;
  messages.push({ role: "user", text });
  await go("Genie");
  drawTray();
  try {
    const result = await api(
      "chat",
      { message: text, expected_confirmation_id, expected_kind },
      "POST",
      (event) => {
        if (muted) return;
        const working = $(".working");
        if (working && event.delta) {
          if (!working.dataset.streaming) {
            working.dataset.streaming = "true";
            working.textContent = "";
          }
          working.append(event.delta);
        }
        if (working && event.tool)
          working.textContent =
            "✦  " + label(event.tool) + " · " + event.ms + " ms";
      },
    );
    if (result.kind === "placed") groupLink = null;
    if (profile) messages.push(result);
  } catch (e) {
    alertUser(e);
    if (profile) {
      try {
        if (!expected_confirmation_id) failedDraft = text;
        messages = (await api("chat")).messages;
      } catch {
        messages = [
          {
            text: "Chat unavailable. Refresh and check your orders before trying again.",
          },
        ];
      }
    }
  } finally {
    pending = false;
    if (profile) {
      try {
        cart = await api("cart");
      } catch (e) {
        alertUser(e);
      }
      if (profile) {
        drawTray();
        if (view === "Genie") chat();
      }
    }
  }
}
async function discover(id) {
  const f = form((v) => {
    filters = Object.fromEntries(
      Object.entries(v).filter(([, value]) => value),
    );
    return go("Discover");
  }, "search");
  const q = input("query", "search", filters.query, {
    required: false,
    placeholder: "Search restaurants or dishes",
    maxLength: 100,
  });
  q.setAttribute("aria-label", "Search restaurants or dishes");
  const ss = select("cuisine", cuisines, filters.cuisine, "All cuisines");
  ss.setAttribute("aria-label", "Cuisine");
  const numeric = (name, title, min, max, step = 1) =>
    field(
      title,
      input(name, "number", filters[name], {
        required: false,
        min,
        max,
        step,
        placeholder: "Any",
      }),
    );
  f.append(
    row(q, submit("Search")),
    el(
      "div",
      "tags",
      ss,
      el(
        "label",
        "check",
        input("open_now", "checkbox", "true", {
          required: false,
          checked: !!filters.open_now,
        }),
        "Open now",
      ),
      el(
        "label",
        "check",
        input("veg_only", "checkbox", "true", {
          required: false,
          checked: !!filters.veg_only,
        }),
        "Veg only",
      ),
      btn(
        "Reset",
        () => {
          filters = {};
          return go("Discover");
        },
        "link",
      ),
    ),
    el(
      "details",
      "",
      el("summary", "", "More filters"),
      el(
        "div",
        "pair",
        numeric("max_price", "Max price (₹)", 1, 1000000),
        numeric("max_eta_minutes", "Max ETA (min)", 1, 1000),
        numeric("min_rating", "Min rating", 0, 5, 0.1),
        numeric("spice_level", "Min spice", 0, 5),
      ),
    ),
  );
  page.replaceChildren(heading("Explore " + profile.city), f);
  const { restaurants } = await api(
    "restaurants?" + new URLSearchParams({ ...filters, limit: 50 }),
  );
  if (epoch !== id) return;
  const grid = el("div", "grid");
  for (const r of restaurants) {
    const b = btn(
      el(
        "div",
        "col",
        row(eyebrow(r.cuisine), badge("★ " + r.rating)),
        el("h3", "", r.name),
        note(
          (r.is_open ? r.eta_minutes + " min" : "Closed") +
            " · " +
            r.dishes.length +
            " matches",
        ),
        el("span", "link", "View menu  →"),
      ),
      () => menu(r.id),
      "card restaurant",
    );
    b.dataset.closed = String(!r.is_open);
    grid.append(b);
  }
  page.append(
    note(
      restaurants.length
        ? restaurants.length + " restaurants · Matches follow your profile."
        : "No matches. Try a wider budget or a different cuisine.",
    ),
    grid,
  );
}
async function menu(rid) {
  const id = ++epoch;
  const {
    restaurant: r,
    dishes,
    blocked_count,
    blocked,
  } = await api("restaurants/" + rid + "/menu?include_blocked=true");
  if (id !== epoch) return;
  const list = el("div", "col");
  for (const dish of dishes) {
    const b = btn("Add", () => change(dish.id, 1, "add"));
    b.disabled = !r.is_open || pending;
    const info = [
      label(dish.veg_type),
      dish.jain_friendly ? "Jain" : null,
      "Spice " + dish.spice_level + "/5",
      dish.eta_minutes + " min",
      "★ " + dish.rating,
    ].filter(Boolean);
    list.append(
      el(
        "div",
        "row item",
        col(
          el("strong", "", dish.name),
          el("div", "dish-tags", ...info.map(badge)),
          dish.allergens.length
            ? note("Contains " + dish.allergens.map(label).join(", "))
            : null,
        ),
        el("b", "", rs(dish.price)),
        b,
      ),
    );
  }
  page.replaceChildren(
    btn("← All restaurants", () => go("Discover"), "link"),
    heading(r.name, badge(r.is_open ? "Open" : "Closed")),
    note(
      r.cuisine +
        " · " +
        r.open_hours +
        " IST · Full menu filtered by your profile",
    ),
    list,
  );
  if (blocked_count)
    page.append(
      el(
        "details",
        "",
        el("summary", "", blocked_count + " items excluded by preferences"),
        ...(blocked || []).map((b) =>
          note(b.name + " · " + b.reasons.map(label).join(", ")),
        ),
      ),
    );
  page.scrollTop = 0;
}
async function orders(id) {
  const { orders } = await api("orders");
  if (epoch !== id) return;
  const nodes = [
    heading(
      "Your orders",
      btn("Refresh", () => go("Orders")),
    ),
  ];
  if (!orders.length)
    nodes.push(
      note("No orders yet."),
      btn("Explore menus", () => go("Discover")),
    );
  for (const o of orders) {
    const box = el(
      "article",
      "card",
      row(eyebrow("Order " + o.order_id.slice(0, 8)), badge(label(o.status))),
      note(stamp(o.placed_at)),
      invoice(o),
    );
    box.dataset.status = o.status;
    if (o.timeline?.length) {
      const timeline = el(
        "details",
        "",
        el("summary", "", "Delivery timeline"),
        ...o.timeline.map((t) => {
          const step = row(
            el("strong", "", label(t.status)),
            note(stamp(t.at)),
          );
          if (t.status === o.status) step.setAttribute("aria-current", "step");
          return step;
        }),
      );
      timeline.open = !["DELIVERED", "CANCELLED"].includes(o.status);
      box.append(timeline);
    }
    if (["PLACED", "ACCEPTED"].includes(o.status))
      box.append(
        btn(
          "Cancel order",
          async () => {
            if (
              await ask(
                "Cancel this order?",
                o.restaurant_name + " · " + rs(o.total),
                "Cancel order",
              )
            ) {
              await api(
                "orders/" + encodeURIComponent(o.order_id) + "/cancel",
                {},
              );
              await go("Orders");
            }
          },
          "link",
        ),
      );
    nodes.push(box);
  }
  page.replaceChildren(...nodes);
}
setInterval(async () => {
  if (!profile || pending || document.hidden || $("dialog").open) return;
  const id = epoch;
  try {
    const c = await api("cart");
    if (view === "Genie" && id === epoch && refreshChatOrders)
      await refreshChatOrders();
    if (
      id === epoch &&
      !pending &&
      JSON.stringify(c) !== JSON.stringify(cart)
    ) {
      cart = c;
      drawTray();
      if (view === "Genie") $(".reply .card .primary")?.remove();
    }
    if (
      view === "Orders" &&
      id === epoch &&
      !page.contains(document.activeElement)
    )
      await orders(id);
  } catch (e) {
    if (profile) alertUser(e);
  }
}, 15000);
async function showGroupGuest(token) {
  auth.hidden = false;
  app.hidden = true;
  const host = $("#entry");
  const load = async () => {
    const data = await api("group/" + encodeURIComponent(token));
    const wrap = col(
      eyebrow("Group order · " + data.city),
      title(data.restaurant_name || "Add to group cart"),
      note(
        "Active rules: " +
          (dietNames[data.effective_diet] ?? data.effective_diet) +
          (data.exclude_allergens?.length
            ? " · No " + data.exclude_allergens.map(label).join(", ")
            : "") +
          ". Only the host can preview and place the order.",
      ),
    );
    if (data.items?.length) {
      wrap.append(
        el("h3", "", "Current group cart · " + rs(data.total)),
        ...data.items.map((x) => lineItem(x, false)),
      );
    }
    const guestName = input("guest_name", "text", "", {
      placeholder: "Your name",
      maxLength: 60,
    });
    const guestDiet = select(
      "diet",
      Object.keys(dietNames),
      data.effective_diet,
    );
    const groupAllergens = el(
      "fieldset",
      "",
      el("legend", "", "Your allergens"),
    );
    for (const a of allergens) {
      groupAllergens.append(
        el(
          "label",
          "check",
          input("allergens", "checkbox", a, { required: false }),
          label(a),
        ),
      );
    }
    const dishes = (data.restaurants || []).flatMap((r) =>
      (r.dishes || []).map((d) => ({ ...d, restaurant: r.name })),
    );
    const dishSelect = el("select");
    dishSelect.name = "dish_id";
    dishSelect.required = true;
    for (const d of dishes)
      dishSelect.add(
        new Option(
          d.name + " (" + d.restaurant + " · " + rs(d.price) + ")",
          d.id,
        ),
      );
    const f = form(async (v, formEl) => {
      await api("group/" + encodeURIComponent(token) + "/items", {
        guest_name: v.guest_name,
        diet: v.diet,
        allergens: new FormData(formEl).getAll("allergens"),
        dish_id: v.dish_id,
        quantity: Number(v.quantity || 1),
      });
      alertUser("Added to group cart");
      await load();
    });
    f.append(
      field("Your name", guestName),
      field("Your diet", guestDiet),
      groupAllergens,
      field("Dish", dishSelect),
      field("Quantity", input("quantity", "number", "1", { min: 1, max: 20 })),
      submit("Add to group cart"),
    );
    wrap.append(f);
    host.replaceChildren(wrap);
  };
  try {
    await load();
  } catch (e) {
    host.replaceChildren(
      title("Group link unavailable"),
      note(e.message || "This group link has expired or been closed."),
      btn("Go to sign in", () => {
        history.replaceState({}, "", "/");
        showEntry("login");
      }),
    );
  }
}
const groupParam = new URLSearchParams(location.search).get("group");
if (groupParam) {
  showGroupGuest(groupParam);
} else {
  enter().catch((e) => {
    if (
      e.code === "UNAUTHORIZED" ||
      /unauthorized|sign in|authenticat/i.test(e.message)
    )
      showEntry();
    else if (!profile) {
      showEntry();
      if (e.code !== "AUTH_REQUIRED") alertUser(e);
    } else {
      alertUser(e);
      page.replaceChildren(btn("Retry loading", enter));
    }
  });
}
