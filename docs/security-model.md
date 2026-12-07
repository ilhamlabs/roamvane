# Security Model

## 1. Threat Model & Mitigations

| Threat | Mitigation |
| --- | --- |
| Remote access to Admin APIs / API key config | Admin FastAPI app runs exclusively on `127.0.0.1:3001`; admin routes are never mounted on `:3000`; Docker publishes `3001` to `127.0.0.1` only. |
| Unauthorized admin changes from local webpages (CSRF / DNS rebinding) | `Host` and `Origin` allowlists, `X-Admin-Token` header or `SameSite=Strict` HttpOnly cookie, installation-generated random 256-bit admin secret. |
| Cross-Site WebSocket Hijacking (CSWSH) | WebSocket handshake checks `Origin` against configured allowed origins (localhost, LAN IP if enabled, active tunnel URL if active). |
| Room-code brute force in public/internet rooms | 6-char room codes are paired with a 128-bit cryptographic `invite_token` (carried in invitation URLs) + per-IP rate limiting. |
| Command injection via `tunnl.gg` | OpenSSH invoked via `asyncio.create_subprocess_exec` with static argument list (no shell), explicit port integers, and strict SSH host-key verification (pinned known_hosts and `StrictHostKeyChecking=yes`). |
| SQL injection | Parameterized SQL values; the few interpolated table identifiers come from fixed internal allowlists. |
| Path traversal in backups/custom maps | Generated backup paths, validated SQLite integrity/schema, and resolved static-file containment checks. |
| Denial of Service (DoS) | Bounded active rooms (`ROAMVANE_MAX_ACTIVE_ROOMS`), bounded room capacity (maximum 50 per room), bounded WebSocket frame size (16 KB), bounded per-connection send queue (slow client disconnection), room/session TTL expiry. |
| Client-side cheating / score tampering | Server computes all Haversine distances, scores, and monotonic round deadlines. Known limitation: Google Maps browser API key & `No Move`/`NMPZ` are browser-enforced and documented as non-tamper-proof against modified clients. |
