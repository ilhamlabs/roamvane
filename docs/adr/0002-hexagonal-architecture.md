# ADR-0002: Hexagonal Architecture (Ports and Adapters)

- **Status:** Accepted
- **Context:** Game rules must remain deterministic and testable without Google Maps API keys, SQLite files, or OpenSSH tunnels.
- **Decision:** Isolate `domain` and `application` behind explicit Python `Protocol` ports, with `infrastructure` adapters and `presentation` controllers wired in `bootstrap.py`.
- **Consequences:** Domain and use-case tests run instantaneously in memory; swapping fake vs. real Maps/Tunnel/Clock/RNG adapters requires zero domain changes.
