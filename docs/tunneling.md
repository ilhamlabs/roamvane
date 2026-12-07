# Public Tunnelling via tunnl.gg

Roamvane integrates with [tunnl.gg](https://tunnl.gg/docs) through a dedicated `TunnelProvider` port and `TunnlGGAdapter`.

## Lifecycle

```mermaid
stateDiagram-v2
    [*] --> STOPPED
    STOPPED --> STARTING : Host approves start_tunnel
    STARTING --> RUNNING : JSON event "tunnel" parsed & HTTPS URL validated
    STARTING --> ERROR : SSH unavailable / exit / timeout
    RUNNING --> RECONNECTING : Unexpected EOF (bounded retries)
    RECONNECTING --> RUNNING : Reconnected
    RECONNECTING --> ERROR : Max retries exceeded
    RUNNING --> STOPPED : stop_tunnel / shutdown
    ERROR --> STOPPED : reset / stop_tunnel
```

## Command & Machine-Readable Output

Roamvane invokes OpenSSH via `asyncio.create_subprocess_exec` (zero shell interpolation):

- Random tunnel: `ssh -n -T -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes -R 80:localhost:3000 proxy.tunnl.gg output=json`
- Stable URL (requires a free tunnl.gg account and a registered SSH key): `ssh -n -T -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes -R 80:localhost:3000 stable@proxy.tunnl.gg output=json`

The first JSON line returns `{"event": "tunnel", "url": "https://...", "subdomain": "...", "stable": ..., "idle_timeout_seconds": 7200, "max_lifetime_seconds": 86400}`.

## Security & Limits

- Host-key verification is **never disabled** (`StrictHostKeyChecking=yes` with the published ED25519 key pinned in `data/ssh_known_hosts`).
- SSH private keys are **never** collected or stored via the web UI; users register their local SSH public key with `tunnl.gg` if they want stable subdomains.
- Free `tunnl.gg` tunnels are subject to provider-controlled session and usage limits; reported limits appear in tunnel status.
- You may also use any manual reverse tunnel (Cloudflare Tunnel, Tailscale Funnel, Caddy/Nginx) pointing at `localhost:3000` by adding its exact hostname to `ROAMVANE_ALLOWED_HOSTS`; expose only gameplay.

Random URLs are the account-free default. Stable URLs simplify exact referrer restrictions but are opt-in. The adapter verifies the host key published at https://tunnl.gg/docs; an upstream key rotation requires an independently reviewed update. No live tunnel is opened by CI.
