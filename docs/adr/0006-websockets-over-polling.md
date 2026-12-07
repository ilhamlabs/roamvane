# ADR-0006: Native WebSockets over Polling

- **Status:** Accepted
- **Context:** Multiplayer rounds require low-latency simultaneous state transitions, submission acknowledgements, and reconnection sync.
- **Decision:** Use native FastAPI WebSockets and browser `WebSocket` with versioned JSON messages, monotonic server deadlines, and heartbeats.
- **Consequences:** Sub-10ms local event delivery and zero per-second countdown broadcast traffic.
