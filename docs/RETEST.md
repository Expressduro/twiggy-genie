# Local release retest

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
