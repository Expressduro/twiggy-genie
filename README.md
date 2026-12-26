# Twiggy Genie

A local food ordering simulator for six Indian cities. Open [Twiggy Genie](http://127.0.0.1:4180), create an account and set your city, budget, diet and exclusions. Try “something spicy under 300, vegetarian, no peanuts” or browse Discover. Confirm only after reviewing the items, quantity, delivery address and price. No real payments or deliveries occur. Dataset allergen labels cannot establish real-world food safety.

## Launch

The installed copy at D:\India AI\twiggy-genie uses Docker Desktop and its own ignored .env with a dedicated Neon database. The supplied parent .env and original data directory are unchanged. Run these commands from the app directory.

```powershell
docker compose up -d --build --wait web
docker compose ps
docker compose stop web
```

For a fresh installation copy .env.example to .env and set DATABASE_URL to a dedicated PostgreSQL connection. Use verify-full for Neon. The web container seeds automatically. For local Node 24 development run npm ci then npm run dev with port 4180 free. Catalog files are already included. The optional LLM_BASE_URL must be an OpenAI-compatible base ending before /chat/completions. Supply LLM_MODEL and LLM_API_KEY together. The installed instance uses the supplied Groq credential for query interpretation. Clear these three settings for deterministic mode. Recreate the container after editing .env. SIM_SPEED=10 accelerates order status tenfold. Opening hours always use India time. Between 02:00 and 10:00 the supplied catalog is closed.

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

The test database is temporary. Tests use localhost port 55440, a separate fixed-clock server on 4182, and Chrome on Windows. On Linux use npx playwright install --with-deps chromium. To change the test password set both TEST_DB_PASSWORD for Compose and a corresponding TEST_DATABASE_URL for verify. The verify command seeds, checks 35 unit tests, 11 independent safety checks and 25 conversation, browser and filter tests at 20:00 IST on port 4183, and 10 integration/browser cases at 14:00 IST, then runs the 40-intent evaluation three times. npm run eval alone expects a running isolated server at BASE_URL, default http://127.0.0.1:4181. The test harness never resets the Neon database.

| Measure | Delivered local test |
|---|---:|
| Passing outcomes | 117/120 |
| Passed all three times | 39/40 |
| Scripted substitutions | 15/120 |
| Measured constraint violations | 0 |
| Mean tool calls per task | 3.625 |
| Task latency p50 / p95 | 162 / 247 ms |
| Model cost per scripted task | USD 0 |

Results include approved alternatives and expected refusals. Excluding scripted substitutions, 102/120 passed. The separate [safety suite](docs/safety-results.json) checks all eight flagged restaurant rows and the three Phase 1 unsafe requests against raw data and local PostgreSQL. It runs with npm run verify. The 40 supplied intents alone do not cover these failures. The additional conversation tests replay the second audit, compare committed lines to the source catalog and exercise both mixed-allergy and tracking sequences in signed-in Chrome. See [the second recheck](docs/RECHECK.md) and [test output](docs/test-results.txt). The repeated failure is intent 34. See [case notes](docs/EVAL_LOG.md) and [raw results](docs/eval-results.json). Timing excludes account creation and grading. Live provider costs and Neon latency are outside this benchmark.

## Connect an MCP client

Use Profile → Create token for a persistent account. Revoke it in Profile when finished. To create an isolated evaluation account in PowerShell, run

```powershell
$base = 'http://127.0.0.1:4180'
$body = @{ diet='veg'; allergens=@('peanut'); city='Bengaluru'; budget=500 } | ConvertTo-Json
$token = (Invoke-RestMethod "$base/api/eval/token" -Method Post -ContentType 'application/json' -Body $body).token
```

Use Streamable HTTP at http://127.0.0.1:4180/mcp with the Authorization header set to Bearer followed by a space and the returned token. Use the environment or a secret store, and keep client configs private. The official SDK client in mcp.ts and integration.test.ts is the verified example. A typical Cursor-style connection looks like this.

```json
{"mcpServers":{"twiggy":{"url":"http://127.0.0.1:4180/mcp","headers":{"Authorization":"Bearer REPLACE_LOCALLY"}}}}
```

For a compatible Claude CLI use `claude mcp add --transport http twiggy http://127.0.0.1:4180/mcp --header "Authorization: Bearer $token"` only on a private machine. The CLI may persist credentials. Third-party desktop clients were not exercised. There is no hosted OAuth connector.

After upgrading from either Phase 1 build, start a new chat, remove any old cart items and restate temporary restrictions. Legacy approvals are invalidated for Genie. Keep permanent requirements in your saved profile. A new chat clears temporary preferences, while an existing cart can retain tighter restrictions until emptied.

Use search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order and cancel_order. Set quantity 0 in set mode to remove. Ask permission before replace_cart, accept_over_budget or high_value_ack. Never retry a write automatically. Check the latest order first. Confirmations expire in five minutes. Orders over ₹2,000 require a separate acknowledgment.

## Operations

Direct REST endpoints and authentication are implemented in server.ts. Check /health for cached database readiness. Changes to a profile clear the current chat and cart. Coordinates default to city centres when omitted. Order refresh uses SSE and polling. Speech controls depend on browser support and permissions. Genie supports English and Hinglish, expiring group-order share links (Cart → Share link; guests can only add safe items, owner confirms), and IST meal-time/weather ranking hints that never override dietary or allergen rules. HTTPS production mode requires NODE_ENV=production and PUBLIC_ORIGIN (with TRUST_PROXY configured for reverse proxies). Restrict network access to a trusted reverse proxy, configure distributed abuse controls and provider spending limits before exposing the eval route publicly. Review [architecture and sources](ARCHITECTURE.md), [dataset](docs/DATASET.md) and [security evidence](docs/SECURITY.html). The running installation is local only. No public deployment or repository URL is verified. The workflow under .github is supplied for CI including secret scanning.

## Credits & References

- [Model Context Protocol (MCP) Specification & TypeScript SDK](https://modelcontextprotocol.io/) — Stateless Streamable HTTP transport and structured tool schemas.
- [Swiggy MCP Food Reference](https://mcp.swiggy.com/builders/docs/start/what-is-swiggy-mcp/) — Tool naming and discovery-to-order workflow inspiration.
- [CaMeL (Defeating Prompt Injections by Design)](https://arxiv.org/abs/2503.18813) — Principle that untrusted data never drives control flow.
- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) — Argon2id configuration baseline.
