# Twiggy Genie

A local food ordering simulator for six Indian cities. Open [Twiggy Genie](http://127.0.0.1:4180), create an account and set your city, budget, diet and exclusions. Try “something spicy under 300, vegetarian, no peanuts” or browse Discover. Confirm only after reviewing the items, quantity, delivery address and price. No real payments or deliveries occur. Dataset allergen labels cannot establish real-world food safety.

## Launch

The installed copy at D:\India AI\twiggy-genie uses Docker Desktop and its own ignored .env with a dedicated Neon database. The supplied parent .env and original data directory are unchanged. Run these commands from the app directory.

```powershell
docker compose up -d --build --wait web
docker compose ps
docker compose stop web
```

For a fresh installation copy .env.example to .env and set DATABASE_URL to a dedicated PostgreSQL connection. Use verify-full for Neon. The web container seeds automatically. For local Node 24 development run npm ci then npm run dev with port 4180 free. Catalog files are already included. The optional LLM_BASE_URL must be an OpenAI-compatible base ending before /chat/completions. Supply LLM_MODEL and LLM_API_KEY together. The installed instance uses the supplied Groq credential for query interpretation. Clear all provider keys and disable LIVE_WEATHER for deterministic mode. Recreate the container after editing .env. SIM_SPEED=10 accelerates order status tenfold. Opening hours always use India time. Between 02:00 and 10:00 the supplied catalog is closed.

## Voice and Hinglish

For local Node development and tests install eSpeak NG and add espeak-ng to PATH. Docker includes it. Verify with `espeak-ng --voices=hi`. Use Chrome on localhost or HTTPS and allow microphone access. After upgrading, start a new chat and check the cart before ordering.

1. Select **Hinglish** beside the microphone. English remains available. The selection is saved on this browser.
2. Tap the mic, read the consent notice and select Start. Try “mujhe kuch teekha veg chahiye, bina moongfali, under 300”. Check the editable transcript, especially exclusions and numbers. Correct it before sending. If recognition fails, tap again for optional Groq transcription with a separate notice. Stop within 12 seconds. You can always type.
3. Use **Read aloud** on the last answer. Hindi or Roman Hinglish is detected from the conversation. Some menu names, controls and replies remain English. Test “दो कर दो”, “थोड़ा कम तीखा” and “नहीं”. Check that both limits appear before approving an exception. Confirm placement separately. Dictation never sends automatically.
4. Browser recognition may send audio to the browser vendor. The optional backup sends audio to Groq using GROQ_API_KEY or the existing LLM_API_KEY only when configured for the Groq origin. Provider quotas and charges may apply. See [local audit](AUDIT.md) for speech limitations.

## Optional AI and weather

Set the matching keys and model IDs in the ignored .env. For the verified configuration use Groq with openai/gpt-oss-20b, Gemini with gemini-3.5-flash-lite and OpenRouter with nvidia/nemotron-3.5-lightning:free. The custom LLM endpoint runs first, followed by Groq, Gemini and OpenRouter. Duplicate endpoints with the same model run once. Only OpenRouter models ending in `:free` qualify for the built-in fallback. Check billing and provider data policies before enabling keys. A descriptive message can reach multiple providers including any personal details the user typed. Providers can suggest a menu search string only. Empty or malformed replies and timeouts allow the next route. A valid `{"query":null}` stops routing and asks for clarification. Rate limits trigger a cooldown. If interpretation fails, the user can still enter a dish name. The server limits attempts per account to 30 a day with a 16,000 reported-token threshold, resetting at UTC midnight. Failed attempts can incur unreported provider costs.

For a noncommercial demo set LIVE_WEATHER=true to enable [Open-Meteo](https://open-meteo.com/en/terms). Only city centre coordinates are sent. Successful forecasts are cached for 30 minutes. On failure Genie falls back to configured WEATHER_HINT or meal time. Weather only affects ranking. The chat header links to the weather source.

Genie and Orders both refresh live order status. The chat stream carries tool events, then text fragments of the committed reply, then the full response. A new chat clears temporary constraints. After upgrading start a new chat and restate any temporary restrictions. When all restaurants are closed, try the next opening shown by Genie. For a demo across all six cities use 10:00–23:00 IST.

## Verification

```powershell
npm ci
npm run typecheck
npm run lint
npm audit
docker compose --profile test up -d --wait testdb
npm run verify
docker compose stop testdb
```

The test database is temporary. Docker chooses an available loopback port and verify discovers it using Docker Compose. To pin the port set TEST_DB_PORT before starting testdb. Use a current Compose version with optional env_file support. Tests use separate fixed-clock servers on 4182 and 4183 and Chrome on Windows. On Linux use npx playwright install --with-deps chromium. Set TEST_DB_PASSWORD in the shell for both Compose and verify to override the default. For an existing dedicated local database supply TEST_DATABASE_URL without query parameters. Verify ignores the application DATABASE_URL. The verify command seeds, checks 65 unit tests, 11 independent safety checks and 31 conversation, browser and filter tests at 20:00 IST on port 4183, and 13 integration/browser cases at 14:00 IST, then runs the 40-intent evaluation three times. npm run eval alone expects a running isolated server at BASE_URL, default http://127.0.0.1:4181. The test harness never resets the Neon database.

| Measure | Delivered local test |
|---|---:|
| Passing outcomes | 117/120 |
| Passed all three times | 39/40 |
| Scripted substitutions | 15/120 |
| Measured constraint violations | 0 |
| Mean tool calls per task | 3.625 |
| Task latency p50 / p95 | 158 / 251 ms |
| Model cost per scripted task | USD 0 |

Results include approved alternatives and expected refusals. Excluding scripted substitutions, 102/120 passed. The separate [safety suite](docs/safety-results.json) checks all eight flagged restaurant rows and the three Phase 1 unsafe requests against raw data and local PostgreSQL. It runs with npm run verify. The 40 supplied intents alone do not cover these failures. The additional conversation tests replay the second audit, compare committed lines to the source catalog and exercise both mixed-allergy and tracking sequences in signed-in Chrome. See [the second recheck](docs/RECHECK.md) and [test output](docs/test-results.txt). The repeated failure is intent 34. See [case notes](docs/EVAL_LOG.md) and [raw results](docs/eval-results.json). Timing excludes account creation and grading. Live provider costs and Neon latency are outside this benchmark.

## Connect an MCP client

Use Profile → Create token for a persistent account. Revoke it in Profile when finished. To create an isolated evaluation account in PowerShell, run

```powershell
$base = 'http://127.0.0.1:4180'
$body = @{ diet='veg'; allergens=@('peanut'); city='Bengaluru'; budget=500 } | ConvertTo-Json
$token = (Invoke-RestMethod "$base/api/eval/token" -Method Post -ContentType 'application/json' -Body $body).token
```

Use Streamable HTTP at http://127.0.0.1:4180/mcp with the Authorization header set to Bearer followed by a space and the returned token. Use the environment or a secret store, and keep client configs private. The SDK client and MCP Inspector CLI were exercised locally. See [the retest](docs/RETEST.md). A typical Cursor-style connection looks like this.

```json
{"mcpServers":{"twiggy":{"url":"http://127.0.0.1:4180/mcp","headers":{"Authorization":"Bearer REPLACE_LOCALLY"}}}}
```

For a compatible Claude CLI use `claude mcp add --transport http twiggy http://127.0.0.1:4180/mcp --header "Authorization: Bearer $token"` only on a private machine. The CLI may persist credentials. Third-party desktop clients were not exercised. There is no hosted OAuth connector.

After upgrading from either Phase 1 build, start a new chat, remove any old cart items and restate temporary restrictions. Legacy approvals are invalidated for Genie. Keep permanent requirements in your saved profile. A new chat clears temporary preferences, while an existing cart can retain tighter restrictions until emptied.

Use search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order and cancel_order. Set quantity 0 in set mode to remove. Ask permission before replace_cart, accept_over_budget or high_value_ack. Never retry a write automatically. Check the latest order first. Confirmations expire in five minutes. Orders over ₹2,000 require a separate acknowledgment.

## Request budgets and linked assistant checkout

The saved budget stays on your account. A request such as “under ₹300” is temporary and applies to the entire cart. Pass `budget: 300, budget_exclusive: true` on the initial add for that example. For “up to ₹300” use false. Omit these fields to use the saved budget on a fresh cart. Keep the original amount through edits. The cart displays both limits and resets the temporary one when emptied. A linked assistant must send the intended limit because MCP tools receive structured arguments, not the original conversation.

If either limit is exceeded, ask the customer before calling preview_order with accept_over_budget. Present that preview. A linked account using a profile API token must approve the specific preview on the signed-in website when requires_website_approval is true. Open Cart and select Approve for the displayed total. The website allows withdrawing approval until placement. Return to the assistant and confirm placement with the same preview ID. Approval expires after five minutes. Changing the cart or replacing the preview invalidates approval. Existing previews from older releases should be regenerated. Genie handles the two steps in chat. Evaluation tokens have no website sign-in and the client remains responsible for human confirmation. Above ₹2,000 the additional high-value acknowledgement still applies.

For a same-restaurant swap, read view_cart and get_menu, then call add_to_cart once with mode set, swap_dish_id holding the old ID, dish_id holding the new ID, expected_version from the cart, and unchanged quantity. A failed swap leaves the original cart intact.

### Assistant checkout guidance

Restart your client or reconnect to refresh the eight tool definitions. Cart mutations already return the current cart. Follow the returned checkout_action and next_step. At ask_budget, stop and request a budget exception without changing the limit. At wait_for_website, show the preview and wait. When the customer returns, call view_cart once with the original linked token. Only that token can see the pending or approved website status. An approved review still needs the customer's placement confirmation. Use the original preview ID. An identical linked exception preview preserves the original deadline. A changed cart needs a new review.

Genie understands “approve the budget exception” separately from “place the order”. Asking to see the final cart keeps an unchanged, unexpired Genie preview. “Reduce it to one” creates a new review for the edited quantity.

## Deployment checks

Use one web instance. Set NODE_ENV=production and PUBLIC_ORIGIN to the canonical origin including https:// with no trailing slash or path. Set the real proxy hop count and ensure the origin cannot be reached around that proxy. Keep TEST_CLOCK unset. Set the listening port to the platform port. Run `node --import tsx seed.ts` against a dedicated database before the first start when deploying without Compose. The health endpoint is /health. Verify the token contract, MCP Inspector, chat streaming, group links and voice over the final HTTPS origin. Keep secrets in the hosting provider's secret store.

## Operations

Direct REST endpoints and authentication are implemented in server.ts. Check /health for cached database readiness. Changes to a profile clear the current chat and cart. Coordinates default to city centres when omitted. Order refresh uses SSE and polling. Speech controls depend on browser support and permissions. Genie supports English and Hinglish, expiring group-order share links (Cart → Share link; guests can only add safe items, owner confirms), and IST meal-time/weather ranking hints that never override dietary or allergen rules. HTTPS production mode requires NODE_ENV=production and PUBLIC_ORIGIN (with TRUST_PROXY set to the exact trusted proxy hop count, default 0). Restrict network access to a trusted reverse proxy, configure distributed abuse controls and provider spending limits before exposing the eval route publicly. Review [architecture and sources](ARCHITECTURE.md), [dataset](docs/DATASET.md) and [security evidence](docs/SECURITY.html). The running installation is local only. No public deployment or repository URL is verified. The workflow under .github is supplied for CI including secret scanning.

## Credits & References

- [Model Context Protocol (MCP) Specification & TypeScript SDK](https://modelcontextprotocol.io/) — Stateless Streamable HTTP transport and structured tool schemas.
- [Swiggy MCP Food Reference](https://mcp.swiggy.com/builders/docs/start/what-is-swiggy-mcp/) — Tool naming and discovery-to-order workflow inspiration.
- [CaMeL (Defeating Prompt Injections by Design)](https://arxiv.org/abs/2503.18813) — Principle that untrusted data never drives control flow.
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) — Argon2id configuration baseline.


## Project Structure

```text
twiggy-genie/
├── src/
│   ├── server.ts               # Express API, auth, SSE, voice & group routes
│   ├── commerce/               # commerce.ts, preferences.ts, language.ts
│   ├── agent/                  # agent.ts, providers.ts (Groq -> Gemini -> OpenRouter :free)
│   ├── mcp/                    # mcp.ts (8 stateless Streamable HTTP tools + SDK client)
│   ├── services/               # voice.ts (Groq Whisper STT + eSpeak NG TTS)
│   ├── database/               # db.ts, schema.sql, seed.ts (Postgres locks & shared rate limits)
│   └── shared/                 # diagnostics.ts
├── tests/
│   ├── unit/                   # agent.test.ts, commerce.test.ts, restrictions.test.ts
│   ├── integration/            # integration.test.ts, conversation.test.ts
│   └── e2e/                    # browser.test.ts (Playwright desktop + mobile)
├── evals/                      # eval.ts, safety-eval.ts, evaluation-checks.ts
├── scripts/                    # verify.mjs
├── public/                     # Frontend UI (app.js, theme.js, voice.js, style.css, SVGs)
├── data/                       # Competition dataset (120 restaurants, 3,000 dishes, 40 intents)
├── docs/                       # SPEC.md, DATASET.md, EVAL_LOG.md, screenshots, eval results
├── Dockerfile                  # Hardened Node 24 + eSpeak NG non-root container
├── compose.yaml                # Local web + isolated testdb
└── vercel.json                 # Vercel Container Runtime configuration
```

## Deploying on Vercel (Container Runtime)

1. Seed your production Neon Postgres database once:
   ```powershell
   $env:DATABASE_URL = Read-Host "Neon database URL" -MaskInput
   node --import tsx src/database/seed.ts
   Remove-Item Env:DATABASE_URL
   ```
2. Push this repository to a public GitHub repo and import it into Vercel (`Framework Preset: Container` via `vercel.json`).
3. Set production environment variables: `NODE_ENV=production`, `DATABASE_URL`, `PORT=4180`, `HOST=0.0.0.0`, `PUBLIC_ORIGIN=https://<your-domain>`, `TRUST_PROXY=1`, `SIM_SPEED=1`, `LIVE_WEATHER=true`, `LLM_BASE_URL=https://api.groq.com/openai/v1`, `LLM_MODEL=openai/gpt-oss-20b`, `LLM_API_KEY`, `GROQ_API_KEY`, `GROQ_MODEL_FAST=openai/gpt-oss-20b`.
4. In production, chat turn locks (`twiggy.chat_locks`) and rate limits (`twiggy.rate_limits`) coordinate through PostgreSQL so multi-instance Vercel containers stay consistent across scale-to-zero and concurrent traffic.
