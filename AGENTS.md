# AGENTS.md — Contributor & Coding Agent Guide

This file documents the repository conventions, architecture boundaries, and verification commands for AI coding agents and human contributors working on Roamvane.

## Architecture Boundaries

1. **Backend (`backend/app/`)** — Hexagonal Architecture + Lightweight DDD:
   - `domain/`: Pure Python (dataclasses, enums, stdlib only). MUST NOT import `fastapi`, `pydantic`, `aiosqlite`, `sqlite3`, or infrastructure modules.
   - `application/`: Use cases, DTOs, and `Protocol` ports. Depends only on `domain` and stdlib.
   - `infrastructure/`: Concrete adapters (SQLite, in-memory rooms, location datasets, `tunnl.gg` subprocess, config, security).
   - `presentation/`: Thin FastAPI REST routes, WebSocket handlers, schemas, middleware. Two separate FastAPI apps: public gameplay (`:3000`) and local admin (`127.0.0.1:3001`).
   - `bootstrap.py`: Explicit composition root wiring both listeners to shared application services.

2. **Frontend (`frontend/src/`)** — Simplified Feature-Sliced Design:
   - Strict downward-only imports: `app -> pages -> widgets -> features -> entities -> shared`.
   - Google Maps SDK instances (`google.maps.Map`, `google.maps.StreetViewPanorama`) MUST NOT be stored in reactive Zustand state; manage them inside dedicated controllers/refs in `shared/lib/maps/`.

## Security & Compliance Invariants

- Never expose `/api/v1/admin/*` routes on the public gameplay app (`:3000`).
- Never store API keys in git, logs, or unmasked admin responses.
- Never shell-interpolate arguments for `ssh` (`tunnl.gg`); always use `asyncio.create_subprocess_exec` with argument arrays and host-key checking enabled.
- Never persist Google-derived coordinates or Street View imagery in SQLite; keep round panorama data transient in memory during active matches.

## Verification Commands

- Backend tests: `py -m pytest backend/tests` (or `.venv/Scripts/python -m pytest`)
- Backend lint/format: `ruff check backend` / `ruff format --check backend`
- Backend typecheck: `pyright` (or `mypy backend/app`)
- Frontend lint/typecheck/test/build: `npm --prefix frontend run lint`, `npm --prefix frontend run typecheck`, `npm --prefix frontend test`, `npm --prefix frontend run build`
