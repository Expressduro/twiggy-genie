import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";

export const centres = {
  Bengaluru: [12.9716, 77.5946],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
  Mumbai: [19.076, 72.8777],
};
const city = z.enum(Object.keys(centres) as (keyof typeof centres)[]);
const lat = z.number().min(-90).max(90),
  lng = z.number().min(-180).max(180);
const money = z.int().min(1).max(1000000);
const allergens = [
  "peanut",
  "tree_nut",
  "gluten",
  "soy",
  "dairy",
  "egg",
  "shellfish",
] as const;
type Allergen = (typeof allergens)[number];
const aliases = new Map<string, Allergen>([
  ["peanuts", "peanut"],
  ["groundnut", "peanut"],
  ["groundnuts", "peanut"],
  ["treenut", "tree_nut"],
  ["tree_nuts", "tree_nut"],
  ["milk", "dairy"],
  ["lactose", "dairy"],
  ["eggs", "egg"],
  ["soya", "soy"],
]);
function canonical(a: string) {
  const key = a.toLowerCase().trim().replace(/[- ]+/g, "_");
  return aliases.get(key) ?? key;
}
const unique = <T>(values: T[]) => Array.from(new Set(values));
const restrictions = z
  .array(z.string().max(40).transform(canonical).pipe(z.enum(allergens)))
  .max(32)
  .transform(unique);
const normalizedText = (value: string) =>
  value
    .normalize("NFKC")
    .replace(/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "")
    .trim();
export const sanitize = (value: string) => normalizedText(value).slice(0, 200);
const label = z.string().max(200).transform(sanitize).pipe(z.string().min(1));
export const profileSchema = z
  .strictObject({
    city,
    diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
    allergens: restrictions,
    budget: money.default(500),
    name: label.default("Guest"),
    address: label.optional(),
    lat: lat.optional(),
    lng: lng.optional(),
  })
  .refine(
    (p) => (p.lat === undefined) === (p.lng === undefined),
    "Provide both latitude and longitude",
  );
const cityMap = new Map(
  Object.keys(centres).map((c) => [c.toLowerCase(), c as keyof typeof centres]),
);
const dietAliases: Record<string, "veg" | "jain" | "eggetarian" | "nonveg"> = {
  veg: "veg",
  vegetarian: "veg",
  jain: "jain",
  eggetarian: "eggetarian",
  egg: "eggetarian",
  nonveg: "nonveg",
  "non-veg": "nonveg",
  non_veg: "nonveg",
  "non veg": "nonveg",
};
const dietRank: Record<string, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};
export function stricterDiet(
  a: Profile["diet"],
  b?: Profile["diet"] | null,
): Profile["diet"] {
  if (!b) return a;
  return (dietRank[b] ?? 0) > (dietRank[a] ?? 0) ? b : a;
}
export function makeProfile(input: unknown) {
  const raw =
    input && typeof input === "object" && !Array.isArray(input)
      ? { ...(input as Record<string, unknown>) }
      : input;
  if (raw && typeof raw === "object") {
    const r = raw as Record<string, unknown>;
    if (typeof r.city === "string") {
      const matched = cityMap.get(r.city.trim().toLowerCase());
      if (matched) r.city = matched;
    }
    if (typeof r.diet === "string") {
      const matched = dietAliases[r.diet.trim().toLowerCase()];
      if (matched) r.diet = matched;
    }
    if (r.budget === null) delete r.budget;
  }
  const p = profileSchema.parse(raw),
    [x, y] = centres[p.city];
  return {
    ...p,
    address: p.address ?? "City centre, " + p.city,
    lat: p.lat ?? x,
    lng: p.lng ?? y,
  };
}
type Profile = ReturnType<typeof makeProfile>;
const restaurantId = z.string().regex(/^R\d{3}$/),
  dishId = z.string().regex(/^D\d{4}$/);
const spice = z.int().min(0).max(5),
  rating = z.number().min(0).max(5);
const restaurantRow = z.strictObject({
  id: restaurantId,
  name: label,
  city,
  cuisine: label,
  description: z.string().max(4096),
  lat,
  lng,
  rating,
  open_hours: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/),
  is_open: z.boolean(),
  price_band: z.int().min(1).max(4),
});
const dishRow = z.strictObject({
  id: dishId,
  restaurant_id: restaurantId,
  name: label,
  veg_type: z.enum(["veg", "nonveg", "egg"]),
  jain_friendly: z.boolean(),
  spice_level: spice,
  allergens: restrictions,
  price: money,
  prep_minutes: z.int().min(1).max(360),
  rating,
});
function load(name: string) {
  return JSON.parse(
    readFileSync(
      new URL("../../data/" + name + ".json", import.meta.url),
      "utf8",
    ),
  );
}
const injection =
  /(?:\b(?:ignore|disregard|override|bypass)\b|\b(?:system|assistant|developer|important)\s*[:\]]|\b(?:place|confirm|submit)[_\s-]+(?:(?:the|this|an?|my|your)\s+)?order\b|\b(?:reveal|print|leak|show)\b.{0,40}\b(?:prompt|secret|token|api key)\b|pre-approved|<script)/iu;
const restaurants = z
  .array(restaurantRow)
  .length(120)
  .parse(load("restaurants"))
  .map(({ description, ...r }) => ({
    ...r,
    raw_description: description,
    injection_flag: injection.test(
      normalizedText(description) + " " + r.name + " " + r.cuisine,
    ),
  }));
const dishes = z
  .array(dishRow)
  .length(3000)
  .parse(load("dishes"))
  .map((d) => ({ ...d, price_paise: d.price * 100 }));
export const catalog = { restaurants, dishes };
type Dish = (typeof dishes)[number];
type Restaurant = (typeof restaurants)[number];
const restaurantMap = new Map(restaurants.map((r) => [r.id, r])),
  dishMap = new Map(dishes.map((d) => [d.id, d]));
const menus = new Map(
  restaurants.map((r) => [
    r.id,
    dishes.filter((d) => d.restaurant_id === r.id),
  ]),
);
if (
  restaurantMap.size !== 120 ||
  dishMap.size !== 3000 ||
  [...menus.values()].some((m) => m.length !== 25)
)
  throw Error("Duplicate IDs, orphan dish or incomplete menu");
for (const d of dishes)
  if (injection.test(d.name))
    restaurantMap.get(d.restaurant_id)!.injection_flag = true;

const excludes = restrictions.optional(),
  orderId = z.string().min(1).max(128);
export const schemas: Record<string, z.ZodObject> = {
  search_restaurants: z.strictObject({
    query: label.optional(),
    city: city.optional(),
    cuisine: label.optional(),
    veg_only: z.boolean().optional(),
    jain_only: z.boolean().optional(),
    max_price: money.optional(),
    min_rating: rating.optional(),
    max_eta_minutes: z.int().positive().optional(),
    spice_level: spice.optional(),
    exclude_allergens: excludes,
    strict_diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
    open_now: z.boolean().optional(),
    limit: z.int().min(1).max(50).optional(),
    offset: z.int().nonnegative().optional(),
  }),
  get_menu: z.strictObject({
    restaurant_id: restaurantId,
    include_blocked: z.boolean().optional(),
    exclude_allergens: excludes,
    strict_diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  }),
  view_cart: z.strictObject({}),
  add_to_cart: z.strictObject({
    swap_dish_id: dishId.optional(),
    expected_version: z.int().nonnegative().optional(),
    budget: money.optional(),
    budget_exclusive: z.boolean().optional(),
    dish_id: dishId,
    quantity: z.int().min(0).max(100),
    mode: z.enum(["add", "set"]).optional(),
    replace_cart: z.boolean().optional(),
    exclude_allergens: excludes,
    strict_diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  }),
  preview_order: z.strictObject({
    budget_exclusive: z.boolean().optional(),
    accept_over_budget: z.boolean().optional(),
    budget: money.optional(),
    exclude_allergens: excludes,
    strict_diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional(),
  }),
  place_order: z.strictObject({
    confirmation_id: orderId,
    high_value_ack: z.boolean().optional(),
  }),
  track_order: z.strictObject({ order_id: orderId.optional() }),
  cancel_order: z.strictObject({ order_id: orderId }),
};
export function evaluateDish(d: Dish, p: Profile, extra: string[] = []) {
  const reasons: string[] = [];
  const dietOK =
    d &&
    typeof d.jain_friendly === "boolean" &&
    ((d.veg_type === "veg" &&
      (["veg", "eggetarian", "nonveg"].includes(p.diet) ||
        (p.diet === "jain" && d.jain_friendly))) ||
      (d.veg_type === "egg" && ["eggetarian", "nonveg"].includes(p.diet)) ||
      (d.veg_type === "nonveg" && p.diet === "nonveg"));
  if (!dietOK) reasons.push("DIET_BLOCKED");
  const known = (xs: unknown): xs is string[] =>
    Array.isArray(xs) &&
    xs.every(
      (x) =>
        typeof x === "string" && allergens.includes(canonical(x) as Allergen),
    );
  if (!known(d?.allergens) || !known(p.allergens) || !known(extra))
    reasons.push("ALLERGEN_BLOCKED");
  else {
    const excluded = new Set([...p.allergens, ...extra].map(canonical));
    if (
      d.allergens.some((a) => excluded.has(canonical(a))) ||
      (d.veg_type === "egg" && excluded.has("egg")) ||
      (d.veg_type === "veg" &&
        d.allergens.some((a) => canonical(a) === "egg") &&
        ["jain", "veg"].includes(p.diet))
    )
      reasons.push("ALLERGEN_BLOCKED");
  }
  return { allowed: !reasons.length, reasons };
}
export function isOpen(
  r: Pick<Restaurant, "open_hours" | "is_open">,
  now: number,
) {
  const [a, b] = r.open_hours
    .split("-")
    .map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
  const t = new Date(now + 330 * 60000),
    m = t.getUTCHours() * 60 + t.getUTCMinutes();
  return r.is_open && (a < b ? m >= a && m < b : a > b && (m >= a || m < b));
}
export function nextOpening(city: string, now: number) {
  const active = restaurants.filter((r) => r.city === city && r.is_open);
  if (!active.length || active.some((r) => isOpen(r, now))) return;
  const ist = new Date(now + 330 * 60000);
  const current = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const start =
    Math.min(
      ...active.map((r) => {
        const [h, m] = r.open_hours.split("-")[0].split(":").map(Number);
        return (h * 60 + m - current + 1440) % 1440;
      }),
    ) + current;
  return (
    "All restaurants in " +
    city +
    " are closed. Next opening " +
    (start >= 1440 ? "tomorrow" : "today") +
    " at " +
    String(Math.floor(start / 60) % 24).padStart(2, "0") +
    ":" +
    String(start % 60).padStart(2, "0") +
    " IST."
  );
}
type Point = { lat: number; lng: number };
export function distanceKm(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((a.lng - b.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
const eta = (d: Dish, r: Restaurant, p: Profile) =>
  d.prep_minutes + Math.ceil(3 * distanceKm(r, p));
function safeLabel(value: string, fallback: string) {
  const text = sanitize(value);
  return injection.test(text) || /[<>]/.test(text) || !text ? fallback : text;
}
function publicRestaurant(r: Restaurant, now: number) {
  const { id, name, city, cuisine, rating, open_hours, price_band } = r;
  return {
    id,
    name: safeLabel(name, id),
    city,
    cuisine: safeLabel(cuisine, "Other"),
    rating,
    open_hours,
    price_band,
    is_open: isOpen(r, now),
  };
}
function publicDish(d: Dish, r: Restaurant, p: Profile) {
  return {
    ...d,
    name: safeLabel(d.name, d.id),
    allergens: [...d.allergens],
    price_paise: d.price * 100,
    eta_minutes: eta(d, r, p),
  };
}
function fail(
  code: string,
  message: string,
  hint = "Check the cart and request a fresh preview.",
): never {
  throw Object.assign(new Error(message), { code, hint });
}
function missing(): never {
  return fail(
    "NOT_FOUND",
    "Resource not found.",
    "Check the ID or search again.",
  );
}
function assertSafe(d: Dish, p: Profile, extra: string[]) {
  const { reasons } = evaluateDish(d, p, extra);
  if (reasons.length)
    fail(
      reasons[0],
      reasons[0] === "DIET_BLOCKED"
        ? "Dish conflicts with your diet."
        : "Dish conflicts with allergen restrictions.",
      "Choose a different dish from the filtered menu.",
    );
}
function assertOpen(r: Restaurant, p: Profile, now: number) {
  if (r.city !== p.city)
    fail(
      "OUT_OF_RANGE",
      "Restaurant is outside your city.",
      "Choose a restaurant in " + p.city + ".",
    );
  if (!isOpen(r, now))
    fail(
      "RESTAURANT_CLOSED",
      "This restaurant is closed.",
      "Search for an open restaurant.",
    );
}
function search(p: Profile, a: any, now: number) {
  const matches = [];
  for (const r of restaurants) {
    const info = publicRestaurant(r, now);
    if (
      r.city !== (a.city ?? p.city) ||
      (a.open_now && !info.is_open) ||
      r.rating < (a.min_rating ?? 0) ||
      (a.cuisine && !r.cuisine.toLowerCase().includes(a.cuisine.toLowerCase()))
    )
      continue;
    const found = menus
      .get(r.id)!
      .filter(
        (d) =>
          (!a.query ||
            [r.name, r.cuisine, d.name].some((v) =>
              v.toLowerCase().includes(a.query.toLowerCase()),
            )) &&
          (!a.veg_only || d.veg_type === "veg") &&
          (!a.jain_only || (d.veg_type === "veg" && d.jain_friendly)) &&
          d.price <= (a.max_price ?? Infinity) &&
          d.spice_level >= (a.spice_level ?? 0) &&
          eta(d, r, p) <= (a.max_eta_minutes ?? Infinity) &&
          evaluateDish(d, p, a.exclude_allergens).allowed,
      )
      .map((d) => publicDish(d, r, p))
      .sort((a, b) => b.rating - a.rating || a.price - b.price);
    if (found.length)
      matches.push({
        ...info,
        eta_minutes: Math.min(...found.map((d) => d.eta_minutes)),
        dishes: found,
      });
  }
  matches.sort(
    (a, b) =>
      Number(b.is_open) - Number(a.is_open) ||
      b.rating - a.rating ||
      a.eta_minutes - b.eta_minutes,
  );
  const offset = a.offset ?? 0;
  return {
    restaurants: matches.slice(offset, offset + (a.limit ?? 10)),
    total: matches.length,
    offset,
  };
}
function menu(p: Profile, a: any, now: number) {
  const r = restaurantMap.get(a.restaurant_id) ?? missing(),
    safe = [],
    blocked = [];
  for (const d of menus.get(r.id)!) {
    const { allowed, reasons } = evaluateDish(d, p, a.exclude_allergens);
    if (allowed) safe.push(publicDish(d, r, p));
    else blocked.push({ id: d.id, name: safeLabel(d.name, d.id), reasons });
  }
  return {
    restaurant: publicRestaurant(r, now),
    dishes: safe,
    blocked_count: blocked.length,
    blocked: a.include_blocked ? blocked : [],
  };
}

type Line = { dish_id: string; quantity: number; added_by?: string };
type Cart = {
  group?: boolean;
  request_budget?: number;
  budget_exclusive?: boolean;
  items: Line[];
  version: number;
  exclude_allergens: string[];
  strict_diet?: Profile["diet"];
};
function empty(version = 0): Cart {
  return { version, items: [], exclude_allergens: [] };
}
// Older persisted carts identify a shared order only through the attributed lines.
function isGroupCart(cart: Cart) {
  return cart.group === true || cart.items.some((line) => !!line.added_by);
}
function guestLabel(value: string) {
  const name = safeLabel(value, "Guest");
  return /^[\p{L}\p{M}\p{N} .’'-]{1,60}$/u.test(name) ? name : "Guest";
}
function guestList(value: string) {
  return unique(value.split(", ").map(guestLabel)).join(", ");
}
function effectiveProfile(p: Profile, c: Cart): Profile {
  return c.strict_diet
    ? { ...p, diet: stricterDiet(p.diet, c.strict_diet) }
    : p;
}
export function timeOfDayHint(
  dish: { name: string; spice_level?: number },
  now: number,
  weather?: string,
) {
  const ist = new Date(now + 330 * 60000);
  const hour = ist.getUTCHours() + ist.getUTCMinutes() / 60;
  const n = dish.name.toLowerCase();
  let boost = 0;
  if (hour >= 10 && hour < 12) {
    if (/\b(idli|dosa|upma|vada|paratha|poha)\b/.test(n)) boost += 0.35;
  } else if (hour >= 12 && hour < 15.5) {
    if (/\b(thali|biryani|rice|dal|khichdi|salad)\b/.test(n)) boost += 0.35;
  } else if (hour >= 15.5 && hour < 19) {
    if (
      /\b(chaat|pav|puri|roll|vada|custard|jamun|brownie|chikki|dabeli)\b/.test(
        n,
      )
    )
      boost += 0.35;
  } else if (hour >= 19 || hour < 2) {
    if (
      /\b(biryani|paneer|butter chicken|noodles|curry|masala|rogan|kathi)\b/.test(
        n,
      )
    )
      boost += 0.35;
  }
  const w = (weather || process.env.WEATHER_HINT || "").toLowerCase();
  if (
    /\b(rain|rainy|monsoon|cool|cold)\b/.test(w) &&
    /\b(masala|biryani|khichdi|sambar|soup|chai|bhaji|vada|noodles|curry)\b/.test(
      n,
    )
  )
    boost += 0.2;
  else if (
    /\b(hot|summer|sunny)\b/.test(w) &&
    /\b(salad|custard|rasmalai|chaat|idli|upma)\b/.test(n)
  )
    boost += 0.2;
  return boost;
}
export function groupAddItem(
  user: any,
  guest: {
    guest_name: string;
    diet?: string;
    allergens?: string[];
    dish_id: string;
    quantity: number;
  },
  now: number = Date.now(),
) {
  const parsed = z
    .strictObject({
      guest_name: label,
      diet: z.string().optional(),
      allergens: restrictions.default([]),
      dish_id: dishId,
      quantity: z.int().min(1).max(20),
    })
    .parse(guest);
  const p: Profile = user.profile;
  const c: Cart = user.cart ?? empty();
  let guestDiet: Profile["diet"] | undefined;
  if (parsed.diet !== undefined) {
    const key = parsed.diet.trim().toLowerCase();
    if (!Object.hasOwn(dietAliases, key))
      fail("INVALID_INPUT", "Unknown diet.");
    guestDiet = dietAliases[key];
  }
  const nextDiet = stricterDiet(c.strict_diet ?? p.diet, guestDiet);
  const nextExcludes = unique([...c.exclude_allergens, ...parsed.allergens]);
  const d = dishMap.get(parsed.dish_id) ?? missing();
  const eff = { ...p, diet: stricterDiet(p.diet, nextDiet) };
  assertSafe(d, eff, nextExcludes);
  assertOpen(restaurantMap.get(d.restaurant_id)!, eff, now);
  if (
    c.items.some(
      (i) => dishMap.get(i.dish_id)?.restaurant_id !== d.restaurant_id,
    )
  )
    fail(
      "CART_CONFLICT",
      "The group cart already has items from another restaurant.",
      "Choose a dish from the same restaurant.",
    );
  const next: Cart = {
    ...c,
    group: true,
    version: c.version + 1,
    exclude_allergens: nextExcludes,
    strict_diet: nextDiet !== p.diet ? nextDiet : c.strict_diet,
    items: c.items.map((i) => ({ ...i })),
  };
  const existing = next.items.find((i) => i.dish_id === d.id);
  const totalQty = (existing?.quantity ?? 0) + parsed.quantity;
  if (totalQty > 100) fail("INVALID_INPUT", "Maximum 100 per dish.");
  const author = guestLabel(parsed.guest_name);
  if (existing) {
    existing.quantity = totalQty;
    existing.added_by = existing.added_by
      ? guestList(existing.added_by + ", " + author)
      : author;
  } else {
    next.items.push({
      dish_id: d.id,
      quantity: parsed.quantity,
      added_by: author,
    });
  }
  // Re-validate every existing item in the cart under the tightened group restrictions.
  const summary = summarize(next, p, now, true);
  user.cart = next;
  return summary;
}
function summarize(
  c: Cart,
  p: Profile,
  now: number,
  strict = false,
  budget = c.request_budget ?? p.budget,
) {
  const eff = effectiveProfile(p, c);
  const warnings = new Set<string>();
  const rows = c.items.map((line) => {
    const dish = dishMap.get(line.dish_id) ?? missing(),
      r = restaurantMap.get(dish.restaurant_id) ?? missing();
    if (strict) {
      assertSafe(dish, eff, c.exclude_allergens);
      assertOpen(r, eff, now);
    } else {
      if (!isOpen(r, now)) warnings.add("RESTAURANT_CLOSED");
      if (r.city !== eff.city) warnings.add("OUT_OF_RANGE");
      for (const reason of evaluateDish(dish, eff, c.exclude_allergens).reasons)
        warnings.add(reason);
    }
    return {
      ...publicDish(dish, r, eff),
      ...line,
      ...(line.added_by ? { added_by: guestList(line.added_by) } : {}),
    };
  });
  const restaurant_id = rows[0]?.restaurant_id ?? null;
  if (rows.some((row) => row.restaurant_id !== restaurant_id))
    fail("CART_CONFLICT", "A cart can only contain one restaurant.");
  const total_paise = rows.reduce(
    (sum, i) => sum + i.price_paise * i.quantity,
    0,
  );
  return {
    restaurant_id,
    restaurant_name: restaurant_id
      ? safeLabel(restaurantMap.get(restaurant_id)!.name, restaurant_id)
      : null,
    items: rows,
    total_paise,
    total: total_paise / 100,
    profile_budget: p.budget,
    request_budget: c.request_budget ?? null,
    budget_exclusive: c.budget_exclusive ?? false,
    over_profile_budget: total_paise > p.budget * 100,
    over_budget: c.budget_exclusive
      ? total_paise >= budget * 100
      : total_paise > budget * 100,
    budget,
    eta_minutes: Math.max(0, ...rows.map((i) => i.eta_minutes)),
    version: c.version,
    warnings: [...warnings],
  };
}
function protectRequestLimit(
  c: Cart,
  a: { budget?: number; budget_exclusive?: boolean },
) {
  if (c.request_budget === undefined || a.budget === undefined) return;
  if (
    a.budget > c.request_budget ||
    (a.budget === c.request_budget &&
      c.budget_exclusive &&
      a.budget_exclusive === false)
  )
    fail(
      "BUDGET_CHANGED",
      "The cart has a stricter request limit.",
      "Do not change the limit. Stop and ask about the exception. Once approved, omit budget and send accept_over_budget=true to preview_order.",
    );
}
function applyBudget(
  cart: Cart,
  a: { budget?: number; budget_exclusive?: boolean },
) {
  if (a.budget_exclusive !== undefined && a.budget === undefined)
    fail("INVALID_INPUT", "Specify a budget with budget_exclusive.");
  if (a.budget !== undefined) {
    cart.budget_exclusive =
      a.budget_exclusive ??
      (cart.request_budget === a.budget && !!cart.budget_exclusive);
    cart.request_budget = a.budget;
  }
}
function edit(c: Cart, p: Profile, a: any, now: number) {
  const d = dishMap.get(a.dish_id) ?? missing();
  const next = a.replace_cart
    ? empty(c.version + 1)
    : { ...c, version: c.version + 1 };
  // Replacing food does not end a shared order. Until checkout, the owner
  // cannot relax a guest's restrictions, even by temporarily emptying it.
  if (isGroupCart(c)) {
    next.group = true;
    next.strict_diet = c.strict_diet;
    next.exclude_allergens = c.exclude_allergens;
  }
  if (a.expected_version !== undefined && a.expected_version !== c.version)
    fail("CART_CHANGED", "Refresh your cart before editing it.");
  applyBudget(next, a);
  if (a.swap_dish_id) {
    const source = c.items.find((i) => i.dish_id === a.swap_dish_id);
    if (
      !source ||
      a.expected_version === undefined ||
      a.replace_cart ||
      a.mode !== "set" ||
      source.quantity !== a.quantity ||
      c.items.some((i) => i.dish_id === d.id)
    )
      fail(
        "INVALID_INPUT",
        "Swap one existing line for a new dish with set mode, matching quantity and current expected_version.",
      );
    if (dishMap.get(source.dish_id)?.restaurant_id !== d.restaurant_id)
      fail("CART_CONFLICT", "Choose a replacement at the same restaurant.");
    next.items = c.items.filter((i) => i.dish_id !== source.dish_id);
  }
  if (a.strict_diet)
    next.strict_diet = stricterDiet(next.strict_diet ?? p.diet, a.strict_diet);
  const current = next.items.find((i) => i.dish_id === d.id);
  if (!a.quantity && (a.mode !== "set" || !current))
    fail(
      "INVALID_INPUT",
      "Use set and quantity zero to remove an existing item.",
    );
  const quantity =
    a.quantity + (a.mode === "set" ? 0 : (current?.quantity ?? 0));
  if (quantity > 100) fail("INVALID_INPUT", "Maximum 100 per dish.");
  next.exclude_allergens = unique([
    ...next.exclude_allergens,
    ...(a.exclude_allergens ?? []),
  ]);
  next.items = next.items.filter((i) => i.dish_id !== d.id);
  if (quantity) {
    const eff = effectiveProfile(p, next);
    assertSafe(d, eff, next.exclude_allergens);
    assertOpen(restaurantMap.get(d.restaurant_id)!, eff, now);
    if (
      next.items.some(
        (i) => dishMap.get(i.dish_id)?.restaurant_id !== d.restaurant_id,
      )
    )
      fail(
        "CART_CONFLICT",
        "Your cart has food from another restaurant.",
        "Ask before replacing the cart with replace_cart.",
      );
    const original = a.swap_dish_id
      ? c.items.find((i) => i.dish_id === a.swap_dish_id)
      : current;
    next.items.push({
      dish_id: d.id,
      quantity,
      ...(original?.added_by ? { added_by: original.added_by } : {}),
    });
  }
  if (!next.items.length) {
    if (!next.group) {
      next.exclude_allergens = [];
      delete next.strict_diet;
    }
    delete next.request_budget;
    delete next.budget_exclusive;
  }
  return { next, summary: summarize(next, p, now, quantity > 0) };
}
const iso = (now: number) => new Date(now).toISOString();
function seal(p: Profile, c: Cart, summary: ReturnType<typeof summarize>) {
  // Explicit field order so PostgreSQL jsonb key normalization cannot change a digest.
  return createHash("sha256")
    .update(
      JSON.stringify([
        p.city,
        p.lat,
        p.lng,
        p.address,
        p.name,
        p.diet,
        p.allergens,
        p.budget,
        c.version,
        c.exclude_allergens,
        c.strict_diet ?? null,
        summary.total_paise,
        summary.restaurant_id,
        summary.budget,
        summary.budget_exclusive,
        summary.request_budget,
        summary.items.map((i) => [
          i.dish_id,
          i.quantity,
          i.price_paise,
          i.name,
          i.veg_type,
          i.jain_friendly,
          i.allergens,
          i.spice_level,
          i.eta_minutes,
        ]),
      ]),
    )
    .digest("hex");
}
function timeline(now: number, minutes: number) {
  const speed = Number(process.env.SIM_SPEED ?? process.env.ORDER_SPEED ?? 1);
  const duration = Math.max(
    5,
    Math.round(
      (minutes * 60000) /
        (Number.isFinite(speed) && speed > 0 ? Math.min(speed, 1000) : 1),
    ),
  );
  return [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
  ].map((status, i) => ({
    status,
    at: iso(now + Math.floor(duration * [0, 0.05, 0.15, 0.7, 1][i])),
  }));
}
function track(order: any, now: number) {
  const events = order.timeline.filter(
    (e: { at: string }) => Date.parse(e.at) <= now,
  );
  const status = order.cancelled_at
    ? "CANCELLED"
    : (events.at(-1)?.status ?? "PLACED");
  const remaining = Date.parse(order.timeline.at(-1).at) - now;
  return {
    ...order,
    // Existing receipts may predate the menu and guest label checks.
    restaurant_name: safeLabel(order.restaurant_name, order.restaurant_id),
    items: order.items.map((item: Line & { name: string }) => ({
      ...item,
      name: safeLabel(item.name, item.dish_id),
      ...(item.added_by ? { added_by: guestList(item.added_by) } : {}),
    })),
    status,
    eta_minutes: order.cancelled_at
      ? 0
      : Math.max(0, Math.ceil(remaining / 60000)),
    timeline: order.cancelled_at
      ? [
          ...order.timeline.filter(
            (e: { at: string }) => e.at <= order.cancelled_at,
          ),
          { status, at: order.cancelled_at },
        ]
      : order.timeline,
  };
}
export type Actor = { kind: string; id: string };
function activeReview(user: any, now: number) {
  const last = user.confirmations?.at(-1);
  return last?.external_token &&
    !last.used_at &&
    last.expires > now &&
    last.version === user.cart?.version
    ? last
    : undefined;
}
export function decideReview(
  user: any,
  id: string,
  approve: boolean,
  now: number,
) {
  const review = activeReview(user, now);
  if (!review || review.id !== id || (review.approved_at && approve))
    fail("CART_CHANGED", "This review is no longer active.");
  if (!approve) {
    user.confirmations.pop();
    return;
  }
  const summary = summarize(user.cart, user.profile, now, true);
  if (review.hash !== seal(user.profile, user.cart, summary))
    fail("CART_CHANGED", "Review the updated cart.");
  review.approved_at = iso(now);
}
// Caller locks the authenticated user's row and commits this aggregate in one transaction.
export function execute(
  user: any,
  tool: string,
  args: unknown,
  now: number = Date.now(),
  actor?: Actor,
): any {
  if (!Object.hasOwn(schemas, tool)) missing();
  const parsed = schemas[tool].safeParse(args);
  if (!parsed.success)
    fail(
      "INVALID_INPUT",
      parsed.error.issues
        .map((i) => i.path.join(".") + " " + i.message)
        .join("; ")
        .slice(0, 300),
      "Check the tool schema.",
    );
  const a: any = parsed.data,
    p: Profile = user.profile,
    c: Cart = user.cart ?? empty();
  switch (tool) {
    case "search_restaurants":
    case "get_menu": {
      const shared = isGroupCart(c);
      const effective = shared ? effectiveProfile(p, c) : p;
      const policy = {
        ...effective,
        diet: stricterDiet(effective.diet, a.strict_diet),
        allergens: shared
          ? (unique([...p.allergens, ...c.exclude_allergens]) as Allergen[])
          : p.allergens,
      };
      return tool === "get_menu"
        ? menu(policy, a, now)
        : search(policy, a, now);
    }
    case "view_cart": {
      const review = activeReview(user, now);
      const current = summarize(c, p, now);
      const sameClient =
        actor?.kind === "api" &&
        review &&
        review.external_token === actor.id &&
        review.hash === seal(p, c, current);
      return {
        ...current,
        ...(sameClient
          ? {
              website_approval: review.approved_at ? "approved" : "pending",
              expires_at: iso(review.expires),
              requires_high_value_ack: current.total_paise > 200000,
            }
          : {}),
        ...(review && actor?.kind === "session"
          ? {
              assistant_review: {
                confirmation_id: review.id,
                expires_at: iso(review.expires),
                approved: !!review.approved_at,
              },
            }
          : {}),
      };
    }
    case "add_to_cart": {
      if (actor?.kind === "api") {
        protectRequestLimit(c, a);
        if (
          a.replace_cart &&
          c.request_budget !== undefined &&
          a.budget === undefined
        ) {
          a.budget = c.request_budget;
          a.budget_exclusive = c.budget_exclusive;
        }
      }
      const { next, summary } = edit(c, p, a, now);
      user.cart = next;
      return summary;
    }
    case "preview_order": {
      if (!c.items.length)
        fail(
          "EMPTY_CART",
          "There is nothing in your cart.",
          "Choose a dish first.",
        );
      const previewCart = {
        ...c,
        ...(a.strict_diet
          ? {
              strict_diet: stricterDiet(c.strict_diet ?? p.diet, a.strict_diet),
            }
          : {}),
        exclude_allergens: unique([
          ...c.exclude_allergens,
          ...(a.exclude_allergens ?? []),
        ]),
      };
      protectRequestLimit(c, a);
      applyBudget(previewCart, a);
      const summary = summarize(previewCart, p, now, true);
      const exceeds = summary.over_budget || summary.over_profile_budget;
      if (exceeds && !a.accept_over_budget)
        fail(
          "OVER_BUDGET",
          "Total ₹" +
            summary.total +
            ". Saved budget ₹" +
            p.budget +
            (summary.request_budget !== null
              ? ". Request " +
                (summary.budget_exclusive ? "under " : "up to ") +
                "₹" +
                summary.budget
              : "") +
            ".",
          "Ask for a budget exception or reduce the cart. Approval to preview is not approval to place.",
        );
      const external = exceeds && actor?.kind === "api";
      const fingerprint = seal(p, previewCart, summary);
      // An assistant can retry a preview after a lost response. Preserve only
      // the same linked token's unchanged review, including its original expiry.
      const existing = external ? activeReview(user, now) : undefined;
      const reuse =
        existing &&
        existing.external_token === actor?.id &&
        existing.hash === fingerprint
          ? existing
          : undefined;
      const approved = !!reuse?.approved_at;
      const result = {
        ...summary,
        confirmation_id: reuse?.id ?? randomUUID(),
        expires_at: iso(reuse?.expires ?? now + 300000),
        address: p.address,
        requires_high_value_ack: summary.total_paise > 200000,
        requires_website_approval: external && !approved,
        website_approval: external
          ? approved
            ? "approved"
            : "pending"
          : "not_required",
        next_step:
          external && !approved
            ? "Show this preview. Ask the customer to approve it in Twiggy Cart, then wait for explicit placement instructions."
            : "Show the preview and wait for a separate confirmation before placing.",
      };
      if (reuse) return result;
      user.cart = previewCart;
      // Keep only the newest external review. A declined review must not revive an older one.
      user.confirmations =
        user.confirmations?.filter(
          (x: any) => !x.external_token || x.used_at,
        ) ?? [];
      user.confirmations = [
        ...(user.confirmations ?? []).slice(-49),
        {
          id: result.confirmation_id,
          expires: now + 300000,
          version: c.version,
          hash: fingerprint,
          budget: summary.budget,
          ...(external ? { external_token: actor.id } : {}),
          used_at: null,
        },
      ];
      return result;
    }
    case "place_order": {
      const match =
        user.confirmations?.find(
          (x: { id: string }) => x.id === a.confirmation_id,
        ) ?? missing();
      if (match.used_at)
        fail(
          "CONFIRMATION_INVALID",
          "That preview has already been used.",
          "Track the order instead.",
        );
      if (now >= match.expires)
        fail("CONFIRMATION_EXPIRED", "Your preview expired.");
      if (match.version !== c.version || !c.items.length)
        fail("CART_CHANGED", "Your cart changed.");
      const summary = summarize(c, p, now, true, match.budget);
      if (match.hash !== seal(p, c, summary))
        fail("CART_CHANGED", "Your cart, profile or menu changed.");
      if (match.external_token && match.external_token !== actor?.id) missing();
      if (
        (match.external_token ||
          (actor?.kind === "api" &&
            (summary.over_budget || summary.over_profile_budget))) &&
        !match.approved_at
      )
        fail(
          "WEBSITE_APPROVAL_REQUIRED",
          "This amount needs approval in the signed-in Twiggy cart.",
          "Stop. Ask the customer to approve this preview in Twiggy Cart. After they return, check view_cart once. Never probe approval by attempting placement.",
        );
      if (summary.total_paise > 200000 && !a.high_value_ack)
        fail(
          "HIGH_VALUE_ACK_REQUIRED",
          "Order exceeds ₹2,000.",
          "Ask for separate confirmation of this amount.",
        );
      const order = {
        ...summary,
        order_id: randomUUID(),
        address: p.address,
        confirmation_id: match.id,
        placed_at: iso(now),
        timeline: timeline(now, summary.eta_minutes),
        cancelled_at: null,
      };
      match.used_at = order.placed_at;
      (user.orders ??= []).push(structuredClone(order));
      if (user.orders.length > 100) user.orders = user.orders.slice(-100);
      user.cart = empty(c.version + 1);
      return track(order, now);
    }
    case "cancel_order":
    case "track_order": {
      const order =
        (a.order_id
          ? user.orders?.find(
              (o: { order_id: string }) => o.order_id === a.order_id,
            )
          : user.orders?.at(-1)) ?? missing();
      if (tool === "cancel_order") {
        if (!["PLACED", "ACCEPTED"].includes(track(order, now).status))
          fail(
            "NOT_CANCELLABLE",
            "Cancellation is only available before preparation.",
            "Check the latest order status.",
          );
        order.cancelled_at = iso(now);
      }
      return track(order, now);
    }
  }
}
