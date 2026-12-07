# High-Level Design (HLD)

## 1. Bounded Contexts

1. **Game Engine Context:** Deterministic match state machine, round lifecycle, distance calculation, Classic/Duels/Team Duels/Battle Royale/Practice/Challenge scoring and elimination rules.
2. **Multiplayer Context:** Rooms, short room codes paired with cryptographic invitation tokens, player sessions, host authority, WebSocket protocol, sequence validation, and reconnection.
3. **Player & Statistics Context:** Local player profiles, match summaries, per-round aggregate statistics, retention pruning, JSON export, and full local data deletion.
4. **Configuration & Providers Context:** Bring Your Own Google Maps API key setup, network exposure mode (`single_player`, `lan`, `tunnl_gg`), API usage metering & soft/hard limits, `tunnl.gg` subprocess management, and SQLite backup/restore.

## 2. Dual-Listener Security Boundary

| Listener | Default Bind | Purpose | Auth Mechanism |
| --- | --- | --- | --- |
| Gameplay (`3000`) | `127.0.0.1` (or `0.0.0.0` on explicit LAN opt-in) | SPA assets, `/api/v1/*`, `/ws/v1/rooms/{id}` | Session bearer token + Room invite token |
| Admin (`3001`) | `127.0.0.1` (container-wide bind only with loopback host publication) | Setup wizard, `/api/v1/admin/*`, `/admin` UI | Local Admin token (`X-Admin-Token` / HttpOnly SameSite=Strict cookie) |

## 3. Browser-Mediated Panorama Resolution

Because Roamvane uses a single browser-facing Google Maps JavaScript API key and never proxies Street View tiles through the backend:
1. The backend selects an independent candidate coordinate from the local dataset (Natural Earth public-domain populated places, or custom user CSV/JSON).
2. In single-player or multiplayer, the **trusted host browser** calls `google.maps.StreetViewService.getPanorama` to resolve an official outdoor panorama near the candidate.
3. The host browser submits the resolved `panoId` and actual starting coordinates to the backend (REST prepare endpoint).
4. The backend stores the resolved coordinates **only in active memory** for the duration of the match, broadcasts **only** `panoId`, initial POV (`heading`, `pitch`, `zoom`), and movement restrictions (`moving`, `no_move`, `nmpz`) to non-host players during `ROUND_ACTIVE`, and reveals coordinates only in `ROUND_RESULTS`.

> **Trust & Compliance Note:** A technically sophisticated player inspecting browser network traffic to Google could observe panorama coordinates; Roamvane targets friendly private multiplayer and documents this openly. Google-derived coordinates and imagery are never persisted to SQLite.
