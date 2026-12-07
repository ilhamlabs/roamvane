# Implementation and verification plan

Repository inspection: 2026-12-07. The existing modular monolith, domain models,
ports, REST routes, WebSocket envelopes, frontend layers, migrations and ADRs are
the starting point. Preserve the existing work and architecture boundaries.

## Milestones

1. Establish the baseline: run domain/integration tests, Ruff, mypy, frontend
   checks and the production build. Baseline: 16 backend and 5 frontend tests pass;
   the existing browser suite has no automatic server lifecycle.
2. Verify playable flows with isolated browser tests: first-time administration,
   single player, a complete five-round multiplayer match and reconnect/reload.
   Correct SDK initialization, usage reservations and controller lifetime issues.
3. Harden authoritative gameplay: bind guesses and panorama resolution to round
   identities, enforce preparation deadlines, validate WebSocket operations and
   replay sequences, and test authorization and concurrent submissions.
4. Harden deployment boundaries: explicit Host/Origin checks, bounded connections,
   localhost administration, safe tunnel subprocess cleanup, portable dependency
   installation and graceful shutdown. Keep all Google round metadata in memory.
5. Synchronize documentation with verified behavior; record benchmarks and real
   provider/platform checks separately from synthetic automated verification.

## Existing contracts

- Public REST `/api/v1`: health, bootstrap, sessions, maps, private rooms, round
  preparation/retry/guess/advance, results and local statistics.
- Administration `/api/v1/admin`: local credential authorization, masked
  configuration, estimated usage, tunnel controls, backup, restore and export.
  These routes are registered exclusively on the administration FastAPI app.
- WebSocket `/ws/v1/rooms/{room_id}`: version 1 JSON envelopes containing type,
  room/round identity, sequence and payload. The server owns scores and deadlines;
  only the trusted host resolves candidate coordinates. See websocket-protocol.md.
- Downward frontend imports; Maps SDK objects live in dedicated controllers.

## External integration limits

Review official Google Maps overview, Street View, billing, policies, security and
global/EEA service terms, plus tunnl.gg documentation before changing adapters.
Real Google credentials and public exposure are optional, explicitly configured
integration checks. Synthetic tests must never contact those services. SDK auth
failures do not expose enough structured detail to reliably distinguish every
billing/referrer error. Google Console remains authoritative for billing.

Release status is provisional until real Maps and tunnel checks, Docker startup,
supported-platform installations and memory/load targets have actually been tested.

## Completed milestones

Implemented the flow, authorization, deadline, SDK lifecycle, durable identity,
transaction, provenance, dependency and packaging corrections above. Final local
checks: 29 backend tests, 8 frontend tests, 3 Chromium flows, lint/format/type checks,
production build, dependency audits, a real-HTTP isolated Docker smoke and the
100-round use-case benchmark. Native installer syntax and Compose configuration
were validated. Detailed evidence and remaining external/platform release checks
are recorded in release-status.md and performance.md.
