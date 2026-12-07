# ADR-0001: Modular Monolith over Microservices

- **Status:** Accepted
- **Context:** Roamvane targets individual self-hosters running on laptops, desktops, or a single Docker container without DevOps infrastructure.
- **Decision:** Implement a single-process Python modular monolith serving both HTTP/WebSocket listeners and static frontend assets.
- **Consequences:** Minimal RAM/CPU footprint (<100 MB idle), zero distributed network hops, trivial setup (`docker compose up`), clear internal boundaries via Hexagonal modules.
