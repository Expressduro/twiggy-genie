# Twiggy Genie audit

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
