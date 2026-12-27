# Twiggy Genie local recheck · 27 December 2026

**NOT READY for production sign-off.** Local simulator and Hindi playback work. Synthetic Hindi transcription made word errors. Real speaker accuracy and some production controls are unverified. No invalid placement or measured constraint violation in the final suites. Test accounts only. Application revision 9fc828a. [Full command output](docs/test-results.txt) · [benchmark](docs/eval-results.json) · [screenshots](docs/screenshots).

## Evidence after remediation

Fresh local clone with a dedicated Docker Postgres instance and fixed clocks. npm ci added 133 packages. npm run typecheck exited 0. npm run lint printed “All matched files use Prettier code style!” npm audit printed “found 0 vulnerabilities”. Seeding twice returned count 3120 each time. npm run verify printed 65, 31 and 13 passes, zero failures or skips, plus “Safety checks: 11 passed, zero orders”. Docker Compose rebuilt and restarted the web service. GET /health returned {"ok":true}.

| Area | Status | Request or test and observed result |
|---|---|---|
| M1 auth and isolation | PASS | npm run verify authenticated session, strict cookie, profile boundary, invalid origin, revocation, evaluation and cross-account tests passed. Browser signup, token creation, revoke, logout and mobile login passed. |
| M2 commerce | PASS | Same run passed hours, distance, multi-item ETA, closure, cancellation, lifecycle and stale data checks. 3,000 raw dish IDs × 32 policy combinations matched. |
| M3 MCP and confirmation | PASS | Inspector CLI over HTTP to /mcp listed all eight with object input and output. Search biryani returned R068 and R116, menu 25, add/view/preview ₹231, place and track PLACED, cancel CANCELLED, logout 200. Concurrent 20-call placement test committed once. Foreign, expired and modified confirmations failed closed. |
| M4 chat | PASS | On local Docker in Chrome, POST /api/chat with the [Hindi request](docs/screenshots/aftervoice-390-hindi.png) returned hi-IN preview ₹272. दो कर दो and थोड़ा कम तीखा each returned budget ₹544 against ₹1,000 saved and ₹300 requested. नहीं returned declined. GET /api/orders returned zero orders. |
| M5 constraints | PASS | Independent safety run returned 11 passes, zero orders. Unit checks cover missing metadata, hidden Unicode, untrusted names, combined diet and allergy, over-budget and second confirmation. [Safety run](docs/safety-results.json) |
| M6 evaluation harness | PASS | npm run verify ran all 40 cases three times, 39/40 each time. 117/120 incl 15 substitutions, 0 measured violations, mean 3.625 calls, p50/p95 158/251 ms, scripted model cost USD 0. No model in the benchmark. |
| Intent 34 | FAIL | All runs returned “no completed preview and order”. At the evaluation clock the cheapest eligible vegetarian item in Hyderabad costs ₹184. The request is dessert under ₹150. Retained the safe refusal and original scoring. |
| G1 stream and trace | PASS | Chrome streamed chat approval passed and [mobile chat](docs/screenshots/aftervoice-390-hindi.png) shows four calls. Stop hides stream output. In-flight work continues. |
| G2 memory | PASS | POST /api/chat with masala dosa under 300, yes, order my usual, no returned preview, placed, preview of same ₹272 large dosa, declined. History length 1. |
| G3 live status | PASS | Authenticated SSE and reconnect limits passed. Browser saw order history and timeline. Simulator, no real courier location. |
| Hinglish edits | PASS | npm test passed mixed allergy lists, quantity, Hindi denial and two-stage confirmation. An older parser emitted “under. 300” after an exclusion. Failing assertion null !== 300 now passes in Hindi and Roman script. |
| Audio output and draft safety | PASS | Chrome received 324956 bytes WAV from POST /api/voice/speak and fired playing. Simulated recognition entered an editable Hindi draft. Dismissing dictated हाँ approval left zero orders. English and Hindi WAV lengths passed. |
| Speech accuracy | FAIL | A synthetic Hindi clip via Chrome MediaRecorder and Groq returned HTTP 200 and an editable draft but misheard paneer. A separate WAV test transcribed डोसा as जोसा. No automatic send. Additional vocabulary did not reliably help and was removed. |
| Real speaker and hardware | NOT VERIFIED | No personal microphone used. Follow the voice steps in README on target devices. Save permanent allergies in the profile and verify every draft. |
| Group links | PASS | HTTP tests originally returned 200 instead of 404 after checkout and profile edits. Both now pass. Verified guest restrictions, link-only denial, cart change invalidation and owner checkout. |
| Weather and time | PASS | npm test passed time/weather ranking and fallback checks. Chrome showed Open-Meteo 22°C and Mild in Bengaluru. |
| Responsive layout | PASS | Chrome screenshots at 360, 768 and 1440 had matching document widths. Keyboard and reduced-motion checks on mock data had zero horizontal overflow. Sampled contrast exceeded 5.4:1 on solid backgrounds. |
| Broader assurance | NOT VERIFIED | No complete accessibility audit, production load and slow-query study, exhaustive XSS/CSRF or voice injection campaign, or browser coverage for every group and outage path. No public domain, public repository date or external desktop assistant tested. |

## Demo in three minutes

- **0–45 seconds** Start a fresh Bengaluru vegetarian profile with peanut excluded and ₹1,000 saved. Set Hinglish and dictate or type “मुझे कुछ तीखा शाकाहारी खाना चाहिए, बिना मूंगफली, 300 रुपये से कम में”. Review the transcript and send. Play the reply and open the trace.
- **45–100 seconds** Check price, ETA, address and Why this pick. Try “दो कर दो”, then “थोड़ा कम तीखा”. Show the [two limits](docs/screenshots/aftervoice-390-budget.png). Decline or approve only the budget exception.
- **100–150 seconds** Check the new preview. Confirm with a deliberate tap for a simulated order, watch tracking, then try “order my usual”. Decline the second order.
- **150–180 seconds** Show the theme, mobile cart and an expiring invitation. In Inspector connect via Streamable HTTP to http://127.0.0.1:4180/mcp with a fresh profile token as Bearer. List tools and view the cart. Revoke the token afterwards.

## Design decisions

The server owns confirmation IDs because only it can atomically check owner, expiry, version, profile, current prices and single use when creating an order. The agent asks when constraints or choices remain unresolved. A safe match can trigger cart edits and preview. The model may suggest a search string only. The Hindi budget regression was fixed by ending ingredient lists at constraint words. Intent 34 remains a documented limitation.

[Before](docs/screenshots/beforevoice-360-chat.png) · [After](docs/screenshots/aftervoice-360-chat.png) · [Dark desktop](docs/screenshots/aftervoice-1440-dark.png)

## Original audit record

## Before changes · 27 December 2026 · 49e62fc

**NOT READY.** The prior test run covered English orders. It missed unsafe Hindi transcript handling.

| Check | Status | Evidence |
|---|---|---|
| Hinglish voice in and out | FAIL | public/app.js selects only en-IN recognition and local English voices. There is no Hindi control. |
| Spoken Hindi diet and allergy | FAIL | In a Mumbai commerce fixture, दूध से एलर्जी with chilli paneer reached preview with no dairy exclusion. शाकाहारी with chicken left the diet nonveg. |
| Multi-turn edits | FAIL | The fixture returned clarify for दो कर दो and started a search for thoda kam teekha. |
| Voice confirmation | FAIL | The prior matcher accepts the ambiguous fragment ha and compatibility-normalized yes. |
| Group scope | FAIL | Prior code clears cart restrictions on replacement or emptying and keeps invites through checkout. |
| Visual accessibility | NOT VERIFIED | Baseline lacks theme switching and a mobile cart sheet. Capture three viewport widths before changes. |
| Auth, commerce, MCP, testing | NOT VERIFIED | Rerun clean verification and Inspector after fixes. |

Backup completed before edits. Dataset JSON matches the supplied files. Local release tests use separate PostgreSQL. Public hosting and external desktop assistants are outside this local audit.
