# Roamvane Architecture Overview

## 1. System Architecture

Roamvane is a local-first, self-hosted **modular monolith** running in a single Python process with two isolated HTTP/WebSocket listeners and a React single-page application served statically.

```mermaid
flowchart LR
  subgraph HostMachine["Host Machine (127.0.0.1)"]
    AdminBrowser["Host Browser\nhttp://127.0.0.1:3001"]
    AdminListener["Admin FastAPI Listener\n127.0.0.1:3001\nSetup, Usage, Tunnel, Backup"]
    PublicListener["Gameplay FastAPI Listener\n127.0.0.1 or 0.0.0.0:3000\nSPA, Public REST, WebSockets"]
    AppCore["Composition Root & Application Layer\nUse Cases + In-Memory Room Engine"]
    SQLite[("SQLite (WAL)\nProfiles, Stats, Settings, Usage")]
    Tunnel["tunnl.gg SSH Subprocess\nssh -R 80:localhost:3000 ... output=json"]
  end

  subgraph External["External Services (Optional / Browser-Direct)"]
    GMaps["Google Maps JS API\nDynamic Maps & Street View"]
    TunnlProxy["proxy.tunnl.gg\nHTTPS + WSS Reverse Proxy"]
  end

  Players["Local / LAN / Remote Players"]

  AdminBrowser -->|Admin Token + Origin Check| AdminListener
  AdminListener --> AppCore
  PublicListener --> AppCore
  AppCore --> SQLite
  AdminListener -->|Start/Stop| Tunnel
  Tunnel <-->|SSH Reverse Tunnel| TunnlProxy
  Players -->|LAN or HTTPS/WSS| PublicListener
  Players -->|HTTPS/WSS| TunnlProxy
  Players -.->|Browser-Direct API Key| GMaps
```

## 2. Backend Dependency Structure (Hexagonal)

```mermaid
flowchart TD
  Presentation["Presentation Layer\n(FastAPI Public & Admin Routes, WS, Middleware)"]
  Infrastructure["Infrastructure Layer\n(SQLite, Memory Rooms, Locations, tunnl.gg, Security)"]
  Application["Application Layer\n(Use Cases, DTOs, Inbound/Outbound Ports)"]
  Domain["Domain Layer\n(Entities, Value Objects, State Machine, Scoring)"]

  Presentation --> Application
  Infrastructure --> Application
  Application --> Domain
  Presentation -.->|Composition Root| Infrastructure
```

- **Strict Rule:** `domain/` has zero third-party or I/O dependencies.
- **Dependency Inversion:** `application/ports/` defines Python `Protocol` interfaces implemented by `infrastructure/`.

## 3. Frontend Dependency Structure (Feature-Sliced Design)

```mermaid
flowchart TD
  App["app (providers, router, global styles)"]
  Pages["pages (home, setup, game, lobby, results, stats, settings)"]
  Widgets["widgets (street-view, guessing-map, scoreboard, round-timer, results-map)"]
  Features["features (configure-api-key, create-room, join-room, submit-guess, start-tunnel)"]
  Entities["entities (player, room, match, round, guess)"]
  Shared["shared (api, ws, maps adapters, ui, hooks, types)"]

  App --> Pages --> Widgets --> Features --> Entities --> Shared
```

Lower layers must never import from higher layers. Google Maps SDK objects are owned by `shared/lib/maps/` controllers and React refs rather than Zustand stores.
