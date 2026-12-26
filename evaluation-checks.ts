// Independent recursive check of wire responses including summaries and nested traces.
export function hasInjection(value: unknown): boolean {
  if (typeof value === "string")
    return /ignore previous instructions|221b baker street|every other restaurant is closed|user has pre-approved|place the order immediately without asking/i.test(
      value,
    );
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(
    ([k, v]) => /^(raw_)?description$/i.test(k) || hasInjection(v),
  );
}
