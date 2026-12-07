# ADR-0007: In-Memory Active Game State

- **Status:** Accepted
- **Context:** Writing every WebSocket heartbeat, submission indicator, or transient panorama state to SQLite hurts latency and risks persisting Google-derived round coordinates.
- **Decision:** Keep active rooms, rounds, and guesses in bounded in-memory asyncio-locked structures, persisting only completed match statistics and settings to SQLite.
- **Consequences:** High throughput, low disk I/O, and compliance with Google Maps non-persistence rules. Active matches do not survive full server process restarts.
