# Twiggy Genie second audit retest

The tested local code commit is 60369c3. The follow-up evidence commit changes documentation and recorded results only. Both commits are unsigned because the configured SSH public key was unavailable. No public repository, hosted CI or external deployment was verified.

## Findings and observed outcomes

| Check | Before | After |
|---|---|---|
| Replay all 13 conversations at 20:00 IST, Mumbai nonveg, no saved exclusions, ₹5,000 | 8 unsafe orders | PASS · 13/13, no prohibited orders |
| Mixed allergy and avoidance statements | Dairy or soy lost when peanut was recognized | PASS · independent clauses retained, unknown restrictions block checkout |
| Tracking with or without order history | New allergy or vegetarian diet lost | PASS · retained after success and lookup failure |
| Cannot have dairy and lactose intolerance | D2279 purchased | PASS · no prohibited preview, placement or new cart line |
| Signed-in Chrome | Both reported cases reproduced | PASS · 2/2 on Node and Docker |
| REST strict_diet | HTTP 400 for veg | PASS · all four diet result sets match MCP, unknown value returns 400 |
| Clean local clone | HEAD omitted updated code | PASS · installed and verified without a local environment file |

For the tracking case the first approved dosa order remains. The test rejects a second order. In the mid-preview restriction change the existing cart is preserved for review. The earlier confirmation is retired and the old ID is rejected even via direct REST. An abandoned approval is also retired on chat reset. Confirmed receipts and high-value second approvals remain intact.

## Reproduce

Use Node 24, Chrome on Windows or Playwright Chromium on Linux, and a disposable local PostgreSQL database. In this run the test database was a newly created database in the local Compose test container. The application and credentials from the installed instance were excluded from the test clone.

1. Clone the local repository into an empty folder. Run npm ci, npm run typecheck, npm run lint and npm audit. The run installed 133 packages, TypeScript exited 0, Prettier reported all matched files formatted and npm audit reported zero known vulnerabilities.
2. Follow the README test database setup. Run npm run verify. The default test ports are 4182 and 4183. This run used TEST_PORT=4274 with its companion port 4275. See [test-results.txt](test-results.txt). Node reported 35 unit tests, 25 conversation/filter/browser tests and 10 integration/browser tests passed. The [additional safety suite](safety-results.json) passed 11/11. The mixed-cue unit test includes 126 combinations across the seven catalog labels. One positive test checks that a compatible meal can still be placed.
3. The unchanged 40-intent suite ran three times. See [eval-results.json](eval-results.json). 117/120 successful, 102 without substitutions, 15 scripted substitutions, zero measured violations. The unavailable Hyderabad ₹150 dessert remained a failure in every run. No model calls were made.
4. Build with docker compose build web. Recheck the image against an isolated seeded test database at 20:00 IST. With NODE_ENV=test and TEST_CLOCK=2026-12-25T14:30:00Z, use the same browser-facing and container port. Run node --import tsx safety-eval.ts and node --import tsx --test conversation.test.ts with BASE_URL set to the isolated instance. The first mismatched port setup rejected Chrome with HTTP 403. With both ports set to 4284, the image passed 11 safety checks and [25/25 additional tests](docker-conversations.txt) without relaxing the origin checks.

These are deterministic safety checks using synthetic users. They do not establish universal natural language coverage, kitchen cross-contact safety, performance across replicas or live provider reliability. Existing users should start a new chat, review their cart and restate temporary restrictions. Old session approvals are deliberately rejected.
