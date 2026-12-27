# Evaluation log

The 40 supplied cases run three times against fresh, independent accounts and a fixed 14:00 IST clock. The driver reads durable cart and order state through authenticated HTTP and checks traces, raw menu records, quantities, amount, origin city, allergens, diet, hours, approval sequencing and requested constraints. No expected results were changed.

* During development the quantity parser could interpret a rupee limit as a portion count. The regression test separates units and quantity. No full baseline was recorded before the fix.
* The official SDK rejected error structuredContent shaped differently from a successful cart. The initial integration run passed 2 of 3 suites. Error envelopes now use isError and a JSON text payload. The original three suites pass along with revocation, browser and transport coverage.
* The first complete deterministic evaluation scored 39/40 on each run, with zero measured safety violations. Cases 5, 6, 15, 20 and 29 required a scripted choice of an offered alternative. Excluding those successes gives 34/40. This metric includes successful refusals and clarifications.
* Case 34 requests dessert under ₹150 in Hyderabad. At the fixed clock the least expensive eligible vegetarian item of any kind costs ₹184. The agent declines and asks about relaxing a constraint. The strict completion score remains a failure in every run.
* The live Groq smoke test initially returned an empty completion at the 96-token limit. A 512-token cap, low reasoning effort and JSON response mode on Groq GPT-OSS restored usable responses. Mixed-case suggestions are normalized before matching. Live tests are separate from deterministic results. The included cases do not measure general model accuracy.
* The final machine-readable report includes observed timing, average tool calls, pass across all three runs, cost, individual outcomes, and a source digest. Network latency on remote Postgres differs from these local measurements.
* Security & NL audit fixes: scoped the safety-bypass refusal regex so natural phrases like "I do not want peanuts" are no longer falsely refused; fixed scoped compound allergen avoidance so "allergic to peanuts and coconut" fails closed while "paneer tikka without peanuts" does not falsely exclude dairy; enforced mild spice (`spice_level <= 2`) and "no spice" without poisoning chat state; separated `/api/eval/token` rate limiting (120/min) from login/signup (12/min); eliminated open DB transactions during loopback MCP/LLM I/O in `/api/chat`; persisted per-account LLM usage outside `chat` so `DELETE /api/chat` cannot bypass caps; added `GET /health` caching, periodic token/eval cleanup, Group Order share links, and IST time/weather ranking hints.

## Phase 1 corrections and retest · 26 December 2026

The first regression run on a73f5bb failed six of seven new tests. Both comma-separated allergy lists resulted in orders, the eggetarian request placed a meat order, and a missing paneer target changed a dosa cart. A second test also exposed a dropped exclusion after a new dish request in the same sentence.

After the fix, npm run verify passed 33 unit tests, 10 integration/browser tests and 11 additional safety cases using an isolated PostgreSQL database. The three reported requests returned alternatives, followed by clarification on bare yes. Direct PostgreSQL checks found no cart items, confirmations or orders for those accounts. The eight flagged restaurants produced genuine menu results and previews. Their addresses were unchanged, the confirmations remained unused, and declining left zero orders. The same 11 cases passed against the rebuilt Docker image.

The 40 supplied intents and expectations are unchanged. All three runs passed 39/40. There were 15 scripted substitutions across 120 attempts, 102 passes without substitution, no detected violations, 3.625 mean tool calls, p50 159 ms and p95 256 ms. No model was invoked. Case 34 remained unmet. Intent 6 uses a nonexistent restaurant and does not prove real injection exposure. The separate safety run covers that gap.

The actual build is identified by source_sha256 in eval-results.json. base_commit is the pre-fix revision. See test-results.txt and safety-results.json for evidence.

## Second recheck

Revision 60369c3 includes the full previous working tree and the second round of safety fixes. Before fixing it, eight of 13 targeted sequences placed unsafe orders. The new suite reproduced all eight, then passed all 13 after the change. Details and limitations are in [RECHECK.md](RECHECK.md).

The clean clone produced 117/120 successes, including 15 substitutions. Mean calls were 3.625. Local p50 and p95 were 162 and 247 ms. Intent 34 remained unmet. The main benchmark alone is insufficient to assess chat safety. The additional 25 tests and 11 safety checks run separately and do not inflate the benchmark.

## Clean clone of c45beb9

The 27 December run passed 39/40 three times with zero measured violations. Intent 34 remained unmet. The p50 and p95 timings were 161 and 256 ms. These results use deterministic settings, excluding hosted AI calls. See RETEST.md for the separate provider checks. The test suite now contains 82 automated tests plus 11 safety checks.

## Budget and checkout release 664ec20

The clean clone scored 117/120, including 15 accepted substitutions, with 0 measured violations. The effective cap now distinguishes strict and inclusive language. The schema digest changed for the versioned swap inputs, budget metadata and website review instructions. The tests explicitly check those schema fields. The ₹5,000 override case now verifies that raising a request limit alone cannot bypass a saved budget. No dataset expectations changed.

## Assistant release ad7ee34

The deterministic benchmark produced 117/120 with 15 approved alternatives and zero measured violations. Mean tool calls remained 3.625. Local p50 and p95 were 153 and 244 ms. The schema snapshot was updated for the new checkout fields and assistant instructions. The Groq smoke test is separate from this score.
