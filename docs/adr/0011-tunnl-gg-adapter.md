# ADR-0011: tunnl.gg as Optional Tunnel Adapter

- **Status:** Accepted
- **Context:** Self-hosters behind NAT/CGNAT need an effortless, free way to share private multiplayer rooms without port forwarding or mandatory accounts.
- **Decision:** Implement `TunnlGGAdapter` behind the `TunnelProvider` port using OpenSSH reverse port forwarding (`output=json`) with explicit host approval, while keeping manual reverse tunnels fully supported.
- **Consequences:** One-click public HTTPS/WSS rooms without coupling game logic to `tunnl.gg`; subject to upstream `tunnl.gg` session timeouts and host OpenSSH availability.
