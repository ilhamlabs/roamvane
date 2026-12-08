# Verification and release status

Roamvane is a development release candidate; real provider and platform checks remain.
Verification uses synthetic Maps visuals and fake tunnel subprocesses unless explicitly stated.

## Implemented and covered

- Pure Python distance/scoring, state transitions, Classic and competitive game rules.
- Separate gameplay and administration applications; administration is absent from public OpenAPI and routes.
- Local credential-protected setup, browser-direct Maps adapters, lazy SDK loading and reusable controllers during rounds/results.
- Classic, Quick Play, country selection, untimed Practice, seeded candidate selection and custom coordinate import.
- Private rooms, cryptographic invitations, shared host-resolved panorama IDs, server scores/deadlines, reconnect snapshots, host controls and round-bound guesses.
- Profiles, durable hashed player credentials, statistics/history, transactional migrations, usage reservations, backups/restore/export and configurable history retention.
- Natural Earth candidate pack with pinned source revision, checksum and public-domain license.
- Multi-stage image, loopback-only Compose port publication, native setup/start scripts and CI.

## Automated verification

Run the backend tests, Ruff and mypy using the commands in AGENTS.md. Run frontend
lint, typecheck, unit tests and production build. `npm --prefix frontend run test:e2e`
builds the frontend and starts an isolated temporary demo installation automatically;
install Chromium first with `cd frontend && npx playwright install chromium`.
Do not run two browser suites simultaneously because both listeners use ports 3000/3001.

Browser flows cover setup without a key, five-round solo matches, five-round private
multiplayer, duplicate-submit UI state, guest reload/reconnection, reloading result
screens, recorded history and public/admin isolation. Regression tests cover
concurrent guesses, stale round IDs, timeout persistence, preparation recovery,
usage cutoff races, Host/Origin/CSRF checks, identity persistence, transaction
rollback, backup restoration and the real tunnel adapter with a fake subprocess.

## Checks still requiring external or platform validation

- Real Google key validation, panorama coverage, billing triggers and SDK attribution/control layout on supported browsers.
- Live tunnl.gg HTTPS/WSS, host-key rotation handling and provider session limits. No public tunnel is opened by automated tests.
- Native setup on clean Linux/macOS machines and Docker on ARM64. Local development checks alone do not prove all platforms.
- Long-running connected-WebSocket load and CPU/browser-memory profiling. The backend benchmark simulates game use cases; it does not open 20 live sockets.
- Review the applicable billing-region Google terms for this trusted-host multiplayer use; documentation review is not a legal determination.

## Product limitations

- The COUNTDOWN state is reserved in the domain; the current flow starts a round immediately after preparation.
- Competitive modes have domain coverage; full browser coverage currently focuses on Classic. Country-based Battle Royale is not implemented; elimination uses distance.
- Challenge seeds reproduce candidate selection, not guaranteed live panorama availability. Share the seed and settings manually.
- Candidate centres favour cities and regional towns, rather than uniform land area or rural road coverage. Exhausted small packs repeat candidates.
- The host browser and unmodified clients are trusted; panorama IDs/SDK traffic can disclose coordinates and client restrictions can be bypassed.
- A browser reload constructs fresh SDK objects and consumes fresh usage estimates. Counters do not enforce Google's billing quotas or count other applications using the key.
- Rooms and reconnect sessions are transient. Restarting the backend ends active matches. A stored browser credential restores the same local player identity and completed statistics.
- LAN bind changes require a restart. Manual reverse proxies require explicit Host allowlist configuration. Stable tunnl.gg URLs additionally require the provider's free account and registered SSH key; random URLs are the default.

## Latest local verification (2026-12-07)

- 29 backend tests, Ruff lint/format and strict mypy passed.
- 8 frontend unit tests, ESLint (including import boundaries), TypeScript and production build passed.
- 3 isolated Chromium end-to-end flows passed: setup, solo and multiplayer.
- Docker image built; isolated real-HTTP Docker smoke passed. Compose configuration validated.
- npm audit and the pinned Python runtime dependency audit reported no known vulnerabilities.
- PowerShell installer parsed successfully; clean native Linux/macOS setup remains unverified.
- The 100-round/20-player use-case benchmark ran; see performance.md for measurements and limits.

The Python TestClient currently emits a non-fatal deprecation notice about its
httpx compatibility path. Audit results describe the advisory databases at the time
of this check, not a guarantee of absence of security issues.

## Browser-only hosted mode verification (2026-12-08)

- 31 backend tests and 22 frontend unit tests passed, with backend/frontend lint,
  backend formatting, strict mypy, TypeScript and the production frontend build.
- 15 isolated Chrome browser checks passed, including full solo/multiplayer
  matches, map expansion, browser-only key persistence, separate browser contexts,
  key removal, storage failures, and retaining invitations through key setup.
- Synthetic keys never appear in application HTTP requests or WebSocket messages.
  Hosted-mode bootstrap never returns a configured legacy host key, and its admin
  endpoint refuses new server-stored Maps keys.
- The new in-app guide links to Google Console, displays the current site's exact
  referrer and explains project billing and browser storage.
- The production Docker image built successfully. Its real-HTTP smoke check passed
  browser-only startup, rejection of shared keys, admin isolation, a complete demo
  match, saved history, nonce CSP and the non-root runtime. Compose config validated.
