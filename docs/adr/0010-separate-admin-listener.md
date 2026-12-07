# ADR-0010: Separate Local Administration Listener

- **Status:** Accepted
- **Context:** Exposing gameplay via LAN or `tunnl.gg` must never allow remote guests to read or alter API keys, tunnel settings, or backups.
- **Decision:** Run two FastAPI apps in the same asyncio event loop: gameplay on `:3000` and administration strictly on `127.0.0.1:3001` with token/origin protection.
- **Consequences:** Strong architectural boundary—admin endpoints do not exist in the public listener's router table.
