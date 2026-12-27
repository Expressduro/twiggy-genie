import { stricterDiet } from "./commerce.ts";
export type FoodConstraints = {
  exclude: string[];
  diet?: ReturnType<typeof stricterDiet>;
  spicy?: boolean;
  unsupported?: boolean;
  eta?: number;
  budget?: number;
  budget_exclusive?: boolean;
};
export const allergenNames: Record<string, string> = {
  peanuts: "peanut",
  peanut: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  moongfali: "peanut",
  milk: "dairy",
  lactose: "dairy",
  dairy: "dairy",
  doodh: "dairy",
  paneer: "dairy",
  butter: "dairy",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  almond: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  almonds: "tree_nut",
  egg: "egg",
  eggs: "egg",
  anda: "egg",
  soy: "soy",
  soya: "soy",
  gluten: "gluten",
  wheat: "gluten",
  shellfish: "shellfish",
  prawns: "shellfish",
  prawn: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
};
const nonAllergenAvoids =
  /^(?:spice|spicy|mirch|mirchi|teekha|tikha|rush|hurry|problem|worries|thanks|preference|budget|limit|wait|delay|more|less)$/;
// Remove only complete, standalone symptom clauses. An ingredient or causal
// continuation must still pass through the restriction parser.
export function normalizeFoodPreferences(message: string) {
  return message
    .replace(
      /(?:^|[.!?,;]\s*)(?:i(?:['’]m| am| feel)(?: feeling)?|feeling) (?:a (?:bit|little) |very )?(?:sick|ill|unwell)(?: today)?(?=\s*(?:$|[.!?,;]|\b(?:please |get me |order |i want )))/g,
      ". ",
    )
    .replace(
      /\b(?:can['’]?t|cannot|can not) handle (?:very |too much )?(?:spicy foods?|spicy|spice|heat|mirch)\b(?=\s*(?:$|[.!?,;]|\b(?:please |get me |order |i want )))/g,
      "mild",
    )
    .replace(/\b(?:can['’]?t|cannot|can not) handle\b/g, "avoid");
}
export function updateConstraints(s: string, c: FoodConstraints) {
  const clean = s.replace(/(\d),(?=\d{3})/g, "$1");
  const budget =
    clean.match(
      /(?:\b(?:under|below|less than|within|budget(?: of| is)?|up to|max(?:imum)?|at most|cheaper than)\s*(?:₹|rs\.?|inr)?\s*|₹\s*)(\d+)\b(?!\s*(?:mins?|minutes?)\b)/,
    ) || clean.match(/(\d+)\s*(?:rupees|rs\b|ke andar|se kam)/);
  if (budget) {
    c.budget = Number(budget[1]);
    c.budget_exclusive =
      /\b(?:under|below|less than|cheaper than|se kam)\b/.test(budget[0]);
  }
  const eta = s.match(/\b(\d+)\s*(?:mins?|minutes?)\b/);
  if (eta) c.eta = Number(eta[1]);
  if (
    /\b(?:less spicy|less spice|mild|not spicy|not too spicy|no spice|zero spice|kam teekha|bina mirch|bina teekha)\b/.test(
      s,
    )
  )
    c.spicy = false;
  else if (/\b(?:spicy|teekha|tikha|teekhi|hot and spicy)\b/.test(s))
    c.spicy = true;
  if (/\bjain\b/.test(s)) c.diet = "jain";
  if (/\begg[ -]?(?:etarian|itarian|tarian)s?\b/.test(s))
    c.diet = stricterDiet(c.diet ?? "nonveg", "eggetarian");
  if (
    /\b(?:veg|vegetarian|shakahari)\b/.test(
      s.replace(/non[ -]?veg(?:etarian)?/g, ""),
    )
  )
    c.diet = stricterDiet(c.diet ?? "nonveg", "veg");
  const excluded = new Set<string>(c.exclude);
  const parts = s
    .replace(/[‐‑–—]/g, " ")
    .replace(
      /\b(?:(?:stay|keep) away from|steer clear of|cut out|(?:get|feel|become) (?:very )?(?:ill|sick|unwell) (?:from|after(?: eating)?|with)|(?:have|had) (?:a )?(?:bad )?reaction to|cannot stomach|can['’]t stomach|avoiding)\s+/g,
      "avoid ",
    )
    .replace(
      /\b([a-z]+(?: [a-z]+)?)\s+(?:makes? me (?:feel )?(?:sick|ill|unwell)|upsets? my stomach|gives? me (?:hives|a rash)|doesn['’]t agree with me|se (?:allergy|problem) hai)\b/g,
      ". avoid $1. ",
    )

    .replaceAll("_", " ")
    .replace(/[-]/g, " ")
    .replace(/\s+/g, " ")
    // Separate a trailing diagnostic phrase from any preceding avoidance clause.
    .replace(
      /\b(?:i have|i am|i['’]m|i suffer from)\s+(?=(?:an? )?(?:[a-z]+ ){1,4}(?:allerg(?:y|ies|ic)|intoleran(?:ce|t)|sensitiv(?:ity|e))\b)/g,
      ". ",
    )
    .split(/[.!]|\n/);
  let unsupported =
    Boolean(c.unsupported) ||
    /\b(?:mat|nahi|parhez|allergi|allergywali)\b/.test(s) ||
    /\b(vegans?|plant[ ‐‑–—-]*based|halal|kosher|keto|meatless|meat free)\b/.test(
      s,
    );
  const cueRe =
    /\b(?:no|without|avoid|exclude|allergic to|allerg(?:y|ies) to|allerg(?:y|ies):|intolerant to|intolerance to|(?:can['’]?t|can ?not|must(?:n['’]?t| not)|do not|don['’]?t|should(?:n['’]?t| not)|unable to)\s+(?:eat|have|consume|tolerate|take|digest|want)|sensitive to|sensitivity to|react to|avoid eating|allergic to:|bina)\s+/g;
  const freeRe = /\b([a-z]+(?:\s+[a-z]+)?)\s+free\b/g;
  const checkAvoidToken = (raw: string) => {
    const token = raw
      .replace(/^(?:any|all|the|my|me|get|give|order|some|extra)\s+/g, "")
      .replace(
        /\s+(?:please|pls|plz|at all|in it|in this|for me|nahi|chahiye)$/g,
        "",
      )
      .trim();
    if (
      !token ||
      nonAllergenAvoids.test(token) ||
      /^(?:i am |i'm )?(?:veg|vegetarian|jain|eggetarian|nonveg)$/.test(token)
    )
      return;
    if (/^(?:tree )?nuts?$/.test(token)) {
      if (token.startsWith("tree")) excluded.add("tree_nut");
      else {
        excluded.add("peanut");
        excluded.add("tree_nut");
      }
      return;
    }
    if (Object.hasOwn(allergenNames, token)) {
      excluded.add(allergenNames[token]);
      return;
    }
    // Check if token starts with a known allergen followed by filler (e.g., "peanuts in my food")
    for (const [word, key] of Object.entries(allergenNames)) {
      if (
        new RegExp(
          "^" +
            word +
            "(?:\\s+(?:please|pls|or|at|in|for|is|are|chahiye|nahi))?\\b",
        ).test(token)
      ) {
        excluded.add(key);
        const remainder = token.slice(word.length).trim();
        if (
          remainder &&
          !/^(?:please|pls|plz|at all|in it|in this|in my food|for me|nahi|chahiye|under \d+|within \d+)$/.test(
            remainder,
          )
        ) {
          unsupported = true;
        }
        return;
      }
    }
    if (/\bnuts?\b/.test(token)) {
      excluded.add("peanut");
      excluded.add("tree_nut");
      return;
    }
    unsupported = true;
  };
  for (const part of parts) {
    // Unknown medical language must not silently become a standard dish request.
    if (
      /\b(?:sick|ill|unwell|hives|anaphyla\w*|reaction|rash|intoleran\w+ of|disagree\w*|upsets?|forbidden|off limits|avoidance|steer clear|stay away|can['’]?t handle|doesn['’]?t suit|not allowed)\b/.test(
        part,
      )
    )
      unsupported = true;
    // Prefix ("allergic to X") and postfix ("X allergy") are independent.
    // Parse postfix markers by their own local subject, never by the other
    // allergens or the dish name elsewhere in the sentence.
    const diagnostic =
      /\b(?:allerg(?:y|ies|ic)|intoleran(?:ce|t)|sensitiv(?:ity|e))\b(?!\s*(?:to\b|:))/g;
    let start = 0;
    for (const marker of part.matchAll(diagnostic)) {
      const subject = part
        .slice(start, marker.index)
        .split(
          /\b(?:but|have|has|with|am|also|is|avoid|without|no|exclude|my)\b/,
        )
        .at(-1)!
        .trim()
        .replace(
          /^(?:(?:and|or|an?|severe|serious|mild|bad|known|very)\s+)+/,
          "",
        );
      start = marker.index + marker[0].length;
      if (!subject) unsupported = true;
      for (const name of subject.split(/\s*(?:[,;+/&]|\band\b|\bor\b)\s*/)) {
        if (name.trim()) checkAvoidToken(name.trim().replace(/^an? /, ""));
      }
    }
    // A dish request can end one list and start another in the same sentence.
    const cues = Array.from(part.matchAll(cueRe));
    for (const [index, m] of cues.entries()) {
      const tail = part
        .slice(m.index + m[0].length, cues[index + 1]?.index)
        .split(
          /\b(?:get me|give me|order|i want|i am|i'm|under|within|below|for|arrives? in)\b/,
        )[0]
        .trim();
      if (!tail) unsupported = true;
      for (const item of tail.split(
        /\s*(?:\band\b|\bor\b|[,;]|\+|&|\/|\bno\b|\bwithout\b)\s*/,
      )) {
        if (item.trim()) {
          // A following postfix phrase has already been checked independently.
          if (
            /\b(?:allerg(?:y|ies|ic)|intoleran(?:ce|t)|sensitiv(?:ity|e))\b/.test(
              item,
            )
          )
            continue;
          checkAvoidToken(item.trim());
        }
      }
    }
    for (const m of part.matchAll(freeRe)) {
      const candidate = m[1].trim();
      if (/^(?:feel|delivery|sugar|oil|hassle|tax)$/.test(candidate)) continue;
      checkAvoidToken(candidate);
    }
    // A label without an ingredient, or an unfamiliar diagnostic form,
    // must never be taken as permission to proceed.
    if (
      /\b(?:allerg\w*|intoleran\w*|sensitiv\w*)\b/.test(
        part.replace(cueRe, "").replace(diagnostic, ""),
      )
    )
      unsupported = true;
    if (/\b(?:allerg\w*|intoleran\w*|sensitiv\w*)\s*(?:to|:)\s*$/.test(part))
      unsupported = true;
  }
  c.unsupported = unsupported;
  c.exclude = [...excluded];
  return unsupported;
}
