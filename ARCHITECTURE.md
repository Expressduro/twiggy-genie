# Twiggy Genie architecture

The ordering problem is how to let assistants find food and request purchases without giving them control over identity, dietary policy, prices or confirmation validity. Swiggy's [food MCP documentation](https://mcp.swiggy.com/builders/docs/start/what-is-swiggy-mcp/) illustrates the discovery, menu, order and tracking workflow. This implementation uses the supplied synthetic dataset. It has no connection to a delivery operator.

```mermaid
flowchart LR
  Browser -->|HttpOnly cookie| Web[Express]
  Web -->|chat| Gate[Genie turn controller]
  Gate -->|unmatched or descriptive phrases| LLM[Optional query interpreter]
  Gate -->|short-lived bearer over loopback| MCP
  Client[External assistant] -->|user bearer| MCP
  MCP --> Service
  Web -->|REST| Service
  Service --> Policy[Validated catalog and policy]
  Service --> PG[(PostgreSQL)]
```

## Boundaries

Node 24 and Express 5 serve the UI, REST routes and official SDK in a single long-running process. This permits fixed internal URLs for the web agent, long-lived event streams and a bounded connection pool. The shipped SDK 1.x uses stateless Streamable HTTP with JSON responses. See the [transport rules](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports). No dependence on an unreleased SDK or a session id. MCP GET returns 405. Tool results carry structured data and summary text. Errors carry JSON in the text part with isError, because validating an error object against the successful result schema broke the real SDK client.

Chat collects each allergy, intolerance and avoidance clause before dispatching edits, tracking or cancellation. A failed lookup retains the new restrictions. Unresolved restrictions block checkout. A conditional database update retires abandoned Genie confirmation IDs, including on chat reset, while preserving consumed receipts and pending high-value second approvals. A new chat retains the cart. Saved profile restrictions always apply. Search, menu, add and preview accept optional strict_diet. The cart retains the stricter diet and cumulative allergen exclusions. The confirmation digest includes both, and placement rechecks the actual menu against them. The controller refuses legacy chat approvals because older parsers could lose exclusions.

The controller has an eight-call limit, tool timeouts, a small approval vocabulary, persisted restrictions and a second approval above ₹2,000. It uses typed operations for edits and ambiguous choices. A provider can suggest only a search string. The provider sees the unmatched message, which can include information the user typed. It receives no stored profile, tool results or credentials beyond its own API authentication. A failed provider response preserves the cart. Each tool mutation is atomic. The versioned single-call swap is atomic. A multi-tool reorder can be partially applied after a network failure. Review the live cart before retrying.

## Persistence

```mermaid
erDiagram
  accounts ||--o{ tokens : owns
  accounts ||--o{ orders : places
  accounts ||--o{ audit_log : generates
  accounts {
    uuid id PK
    text email UK
    text password_hash
    boolean is_eval
    jsonb state
    jsonb chat
  }
  tokens {
    uuid owner FK
    text digest UK
    text kind
    timestamptz expires_at
    timestamptz revoked_at
  }
  orders {
    text id PK
    uuid owner FK
    text confirmation_id UK
    jsonb snapshot
  }
  catalog {
    text id PK
    jsonb item
  }
```

The account state holds the profile, versioned cart, latest 50 confirmations and order snapshots. Chat holds current turn state and 40 messages. The separate orders table enforces confirmation uniqueness. A per-account [PostgreSQL row lock](https://www.postgresql.org/docs/current/explicit-locking.html) serializes writes across processes. Placement rechecks ownership, expiry, use, version, a digest of cart and profile, prices, allergen data, diet and hours. The transaction consumes the preview, records the order, clears the cart and writes an audit event. The advisory lock protects seeding. Chat uses a process-local set of active account IDs and returns HTTP 409 for overlapping turns. One process accepts up to six concurrent session turns and four evaluation turns (six during tests). The final conditional update compares the original chat and profile before saving. MCP writes commit separately, so this check does not roll them back or serialize turns across replicas. Run one web replica until a shared coordination mechanism and multi-replica tests are in place. The web client binds approval clicks to a specific preview and stage. Profile API tokens require a separate session approval for over-budget previews. A per-account lock serializes approval, withdrawal and placement. The preview binds the token ID, budget comparison, items, price, version, profile and expiry. For in-budget previews and evaluation users the MCP client remains responsible for human approval.

The catalog is immutable for the life of a process. The validated JSON release is authoritative. Seed upserts its rows to PostgreSQL for inspection. Editing only the mirror does not change menu behavior. For a new release replace the files and restart all instances together. In a high-volume deployment move historical snapshots out of account JSON, use a versioned catalog service, distributed request counters and a separate migration role. Deployment here is single instance, local port only. Streamed tool events use NDJSON. Orders and live chat cards receive SSE refresh signals with a 15-second polling fallback. ETA and lifecycle derive from coordinates, the slowest preparation time and timestamps.

## Security model

The service hashes passwords with Argon2id using [OWASP's baseline](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Tokens are random 32-byte secrets. The database stores digests. Browser cookies are HttpOnly, SameSite Strict and Secure in HTTPS production mode. API tokens cannot edit profile settings or mint credentials. The eval endpoint provisions isolated synthetic accounts. Sessions and eval tokens expire after seven days, MCP keys after 30 days, internal tokens after two minutes or earlier cleanup. Seed removes expired tokens and eval accounts older than eight days. An hourly cleanup also removes expired group links, tokens and old evaluation accounts while the server runs.

Authorization is enforced in services with parameterized queries. There is no database RLS layer. Browser strings use DOM text nodes, static assets are same origin, and restaurant descriptions never enter tools. Security evidence and release caveats are in docs/SECURITY.html.

The routing and city-weather code lives in providers.ts. Provider cooldowns and forecast caches are per process. Per-account attempted calls and estimated token usage are stored in the account record. Only the selected model is shown in the response. Failed or discarded attempts may affect provider billing. UI streams contain committed answer fragments and a final message. Live status cards refresh through authenticated REST on SSE connect, reconnect and lifecycle events.

Temporary food preferences are parsed in preferences.ts. Agent decisions and session approval validation share one approval matcher. Provider attempts are reserved before network I/O and retries count against the process limit of 600 per hour. A typed null ends interpretation. Missing content permits fallback without a cooldown. An HTTP error or network failure can trigger a cooldown. Reverse proxy trust defaults to zero hops. Test database discovery uses the Compose loopback mapping and ignores application credentials.

## Health and incident diagnostics

Docker checks /live without contacting the database. Route traffic using /health, which returns 503 when PostgreSQL is unavailable. Concurrent checks share one query. Success is cached for three seconds. Failed probes back off from one to thirty seconds. The server records the first outage, every tenth failed probe and recovery with a reason category and a request ID. No commerce write is automatically retried. The database client bounds connection and query wait times.

The X-Request-Id response header correlates a tool request with twiggy.audit_log.request_id. The column is nullable for historical entries. New failures log the route template or middleware name and a sanitized category, without SQL, raw request bodies, credentials or addresses. Internal MCP calls have their own request IDs.

MCP exposes checkout instructions at initialization and returns checkout_action and next_step in cart responses. These fields guide external clients. Authorization remains in commerce.ts. Website approval visibility is scoped to the original profile token, live cart version, expiration and matching preview digest. The read-only cart status does not reveal a confirmation ID to that token. Duplicate previews for an unchanged external exception reuse the existing ID and expiry. Closing a review or changing the cart removes its approval status.

## Language, audio and consent

The browser saves the recognition locale on this device. The controller detects response language from the user's text and conversational context. language.ts normalizes bounded Hindi vocabulary, lists, amounts and editing phrases for the parser. Approval is evaluated separately on the original message. Revision 6 invalidates older session decisions. A profile limit and a request limit can coexist. Approving an exception permits a new preview and requires another decision for placement.

English uses a local browser voice if available. For Hindi or missing English voices the session sends the reply to POST /api/voice/speak. A bounded eSpeak NG subprocess receives UTF-8 via standard input and emits WAV in memory. Only the configured binary is executed. No cloud TTS. Audio object URLs are revoked on completion or navigation. Reading is optional.

Browser recognition is primary. After a failure or on browsers without recognition the user can consent to recording a short clip with MediaRecorder. POST /api/voice/transcribe takes a session, a supported audio type and at most 1 MiB. A fixed Groq endpoint receives the audio and locale. Twiggy keeps no recording. Both voice routes are rate limited with at most three concurrent requests per operation per process. Recognition only fills a draft. A pending preview triggers a further dialog before sending dictated text. Saved restrictions remain important because speech can omit words. Stopping streamed display leaves in-flight work running. Retry restores an editable draft and never silently replays an order.

Group links retire at checkout or profile reset. Guest adds recheck the link after locking the account. Shared restrictions survive replacement and temporarily empty carts. Names and labels are treated as untrusted data. The simulator timeline indicates states only, with no GPS position.


## Modular Layout & Multi-Instance Vercel Coordination

The codebase is organized as a modular monolith under `src/` (`server.ts`, `commerce/`, `agent/`, `mcp/`, `services/`, `database/`, `shared/`), with test suites separated under `tests/` (`unit/`, `integration/`, `e2e/`), evaluations under `evals/`, and verification orchestration under `scripts/verify.mjs`.

For container platforms such as Vercel Container Runtime that scale to zero or run multiple concurrent replicas, per-user chat turn exclusivity uses an expiring PostgreSQL lock table (`twiggy.chat_locks`) acquired outside any open transaction, and production rate limiting uses a shared PostgreSQL store (`twiggy.rate_limits`). Both tables are pruned during `seed()` and periodic `cleanup()`.
