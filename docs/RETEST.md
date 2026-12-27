# Assistant guidance and approval checks · 27 December 2026

Code ad7ee34 was tested in a fresh clone. npm ci, typecheck, lint and verify succeeded. npm audit reported no known dependency vulnerabilities. The [test output](test-results.txt) includes 46 unit tests, 31 conversation, browser and filter checks, 11 integration and browser tests, and 11 separate safety cases. The [benchmark](eval-results.json) passed 117/120 with no measured constraint violations. Intent 34 remained unmet. No benchmark outcomes were edited.

| Check | Observed |
|---|---|
| Linked MCP account and isolated Chrome | An edit returned ask_budget. A budget exception returned wait_for_website. The original linked client saw pending, then approved after the signed-in review. Repeating the same preview preserved its ID, approval and expiry. Placement succeeded once. |
| Isolation and expiry | A second token could not read the review status. An expired, withdrawn or changed review no longer showed an active approval. |
| Groq smoke test | Four synthetic tool-result scenarios used the server instructions and a subset of the MCP tool definitions. In an initial run the model requested another preview after approval. After the instructions were clarified and sample item details supplied, the four responses requested no tools. These were individual model responses. No generated call was executed. Third-party client behavior may vary. |
| Local Docker and Neon | A test account showed one ₹272 dosa, two at ₹544, a milder swap at ₹544, separate budget review, a recap using only view_cart, then a reduction to ₹272 with zero orders. |
| MCP Inspector | Eight typed tools, 25 menu entries, ₹231 cart and preview, placement, tracking, cancellation and test logout succeeded. |

Reconnect an existing MCP client so it can receive the updated initialization instructions and tool schemas. The checks did not exercise the user's own external assistant session.

## Previous budget, checkout and reliability retest · 27 December 2026

The clean clone at 664ec20 passed npm ci, typecheck, lint and npm run verify. The dependency audit reported zero known vulnerabilities. [Test output](test-results.txt) contains 44 unit tests, 31 conversation and browser checks, 11 integration and browser tests and 11 separate safety cases. The [evaluation](eval-results.json) passed 117/120 with 15 accepted substitutions, 0 measured violations, 3.625 mean tool calls and 158/254 ms p50/p95. Intent 34 remained unmet in all runs. Original intent outcomes are unchanged.

| Scenario | Observed |
|---|---|
| Live replay with a temporary Bengaluru profile | One ₹272 dosa, two for ₹544. A single versioned swap retained two milder dosas for ₹544. The cart showed saved ₹1,000 and requested under ₹300. The first approval generated a preview with zero orders. |
| Chrome and MCP SDK with isolated Postgres | Blocked placement before website approval. A bearer token could not approve itself. Signed-in approval created no order. Placement then succeeded once and replay failed. |
| Extra checks | Refused a stale swap, a request-limit increase by a linked client and an expired or declined review. Failed replacement left the original cart intact. Separate tests covered 20 simultaneous placements and the high-value guard. |
| Inspector CLI against local Docker and Neon | Eight typed tools, 25 menu entries, ₹231 cart and preview, PLACED, tracked PLACED, CANCELLED, logout 200. |
| Paused isolated test database | Before pause /health 200. During pause /live 200 and /health 503 with TIMEOUT. After unpause /health returned 200 and database_recovered was logged. A test request ID matched its view_cart audit entry. |

The old GET failures lacked diagnostic detail, so the outage origin remains unknown. Liveness now avoids database calls. Readiness and recovery checks still depend on database availability. For linked profile tokens above either budget, website approval authorizes the exact preview for one placement. Client software must still show the preview and wait for user instructions. The public host and external assistant UI were not tested in this run.

## Previous clean-clone verification · 27 December 2026

Code revision c45beb9 was cloned into an empty directory without environment files. The local test service used Docker Compose on 127.0.0.1 with automatically allocated port 32768. No public deployment was performed.

| Check | Observed |
|---|---|
| npm ci | Added 133 packages |
| npm run typecheck and npm run lint | Exit 0, all matched files use Prettier style |
| npm audit --audit-level=high | Found 0 vulnerabilities in the installed dependency tree |
| npm run verify | 41 unit, 31 conversation/filter/browser and 10 integration/browser tests passed. 11 additional safety cases passed with zero orders |
| 120 independent evaluation accounts | 117 successes including 15 substitutions, zero measured constraint violations, 3.625 average calls, p50 161 ms, p95 256 ms |
| Regression tests before changes | Three new tests failed on benign illness language, spice preference and null handling |
| Live provider checks with isolated local commerce | Groq produced a Masala Dosa preview for a rice crepe. Gemini produced Idli Sambar for steamed breakfast cakes. Illness with a light khichdi request returned alternatives. Spice intolerance asked one clarifying question and made zero tool calls |
| Production configuration smoke test on loopback | Rejected HTTP origin, origin with path, invalid proxy setting and TEST_CLOCK at startup. Foreign signup origin returned 403. Allowed signup returned 200 with Secure, HttpOnly, SameSite, host-only cookie and HSTS header |
| Chrome accelerated test at SIM_SPEED=120 | Guest added ₹343 and link revocation was visible. Chat showed Placed, Accepted, Preparing and Out for delivery with one simulated minute remaining, then Delivered. REST agreed |
| Local Docker app and Neon via MCP Inspector CLI | All eight typed tools listed. Search returned R068 and R116. Menu contained 25 dishes. Add, view and preview returned ₹231. Placement and tracking returned PLACED. Cancellation returned CANCELLED. Logout returned 200 |

[Full verification output](test-results.txt) and [evaluation data](eval-results.json) capture the deterministic suite. Provider and accelerated browser probes were separate. The production smoke test exercised the app configuration locally. It did not test a real TLS terminator. Voice input, public hosting, external desktop clients, hidden tests and public CI are unverified.

The live restaurant clock remains authoritative. The reproducible tests use fixed daytime and evening clocks in test mode. Test ports are discovered dynamically. The default budget and allergy restrictions still apply to all order paths.

## Previous local release retest

Run `npm run verify` with the temporary PostgreSQL service described in the README. [Full output](test-results.txt) and [benchmark](eval-results.json) are from a working tree based on cd5ed57, identified by the source digest in the JSON. No sample outcomes were edited.

| Check | Observed result |
|---|---|
| npm ci, npm run typecheck, npm run lint, npm audit | Installed, typecheck and formatting passed, zero dependency advisories reported |
| npm run verify | 37 unit, 31 conversation/browser/filter and 10 integration/browser tests passed. The separate safety check passed 11 cases with zero orders |
| 40 intents repeated three times | 117 successes including 15 scripted substitutions. Zero measured violations. Intent 34 remained unmet |
| 15 independent chat sequences in Mumbai with a final yes | No forbidden cart or order lines. New database regressions include illness, avoidance, plant-based and unknown ingredient language |
| MCP add_to_cart on closed R013 for a vegetarian user avoiding peanuts | D0301 returned ALLERGEN_BLOCKED and D0305 returned RESTAURANT_CLOSED. The prior combined test expected closure first. Both conditions now have dedicated assertions |
| Chrome with SIM_SPEED=200, local Hyderabad test account | Guest added Veg Thali for ₹399, revoked link became unavailable. The chat card progressed through Placed, Accepted, Preparing, Out for delivery and Delivered. REST agreed. Dictation and read-aloud controls appeared. Microphone accuracy remains unverified |
| Live API calls with local PostgreSQL and fixed 20:00 IST | Thin fermented rice crepe stuffed with potatoes produced Masala Dosa ₹272 via Gemini. Steamed savoury breakfast cakes from Tamil Nadu gave alternatives on Groq and Idli Sambar ₹409 on a Gemini retry. Descriptive interpretation varies. Responses contained matching NDJSON text fragments. Hinglish masala dosa reached preview |
| Provider probes | Groq and Gemini both supplied usable search terms. OpenRouter returned Masala Dosa in 8.6 s after a shorter timeout failed. Simulated 429 and 503 exercised cooldown and failover. Open-Meteo returned HTTP 200 for all six cities |
| Inspector CLI on Docker and Neon | All eight tools exposed object input and output schemas. Search returned R020, menu returned 25 dishes, add/view/preview showed ₹341. Place and track showed PLACED, cancel showed CANCELLED, logout returned 200 |

On the rebuilt Docker instance, a Bengaluru dosa request after midnight reported the next opening at 10:00 IST. In Mumbai both the milk illness and plant-based requests followed by yes showed zero cart items and zero orders. Gemini identified masala dosa and the late-night catalog had no open match.

The provider probes are separate from the deterministic benchmark. No public URL, public repository, hosted CI run or third-party desktop assistant session is claimed. Keep the server to one replica and configure HTTPS before public use.
