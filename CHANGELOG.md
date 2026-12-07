# Changelog

All notable changes to Roamvane will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] - 0.1.0 development candidate

### Added

- Initial Roamvane modular monolith architecture (FastAPI backend + React/TypeScript/Vite frontend).
- Dual-listener isolation (`:3000` public gameplay, `127.0.0.1:3001` local administration).
- Setup wizard for Bring Your Own Google Maps JavaScript API key, usage caps, and multiplayer networking.
- Single-player modes: Classic, Quick Play, Country Challenge, Practice, and Demo Mode.
- Multiplayer WebSocket engine: Private Classic, Duels, Team Duels, Battle Royale, and Challenge Mode.
- LAN multiplayer and optional `tunnl.gg` OpenSSH reverse tunnel integration.
- SQLite persistence with versioned migrations, statistics, match history, custom maps, and backup/restore.
- Multi-stage Docker build, Docker Compose, native setup/start scripts, CI workflows, and full documentation.

### Corrected and verified

- Round identity checks, timeout scoring/persistence, preparation recovery and bounded practice history.
- Browser reload identity, revision-ordered room snapshots, reconnect state and result-map reuse.
- Strict Host/Origin checks, CSRF header, nonce-based script CSP, bounded socket writers and kicked-client removal.
- Transactional writes/migrations, hashed durable player credentials, retention and validated SQLite backup/restore.
- Reproducible, licensed Natural Earth candidate pack and corrected duplicate avoidance.
- Portable runtime lockfile, packaged data/migrations, shared signal shutdown and current dependency security fixes.
- Isolated setup, five-round solo and multiplayer browser tests, plus game/security/provider regressions.

Real Maps billing/coverage, live public tunnel and clean supported-platform release
validation remain tracked in docs/release-status.md.
