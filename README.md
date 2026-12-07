# Roamvane

**Explore anywhere. Guess everywhere.**

Roamvane is an open-source, self-hosted geography guessing game powered by your own Google Maps API key and Google Street View. Run it natively or in Docker without a central Roamvane server or account. Real Street View requires your own Google billing account; the included demo runs without a key.

This is a development release candidate. See [verification and remaining release checks](docs/release-status.md) before internet deployment.

> **Disclaimer:** Roamvane is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Google LLC or GeoGuessr AB. Google Maps imagery and platform data remain subject to Google Maps Platform Terms of Service. The MIT license applies only to Roamvane's original source code.

## Features

- **Single-Player Modes:** Classic (5 rounds, 25,000 max score), Quick Play, Country Challenge, and Practice (untimed, unlimited rounds).
- **Multiplayer Modes:** Private Classic (LAN or public via `tunnl.gg`), Duels, Team Duels, Battle Royale, and deterministic Challenge Mode.
- **Movement Rules:** Moving, No Move, and No Move / No Pan / No Zoom (NMPZ).
- **Bring Your Own Key (BYOK):** Guided first-time setup wizard for Google Maps JavaScript API (Dynamic Maps & Dynamic Street View), with local API usage estimates and configurable warning/cutoff thresholds.
- **Dual-Listener Security Architecture:** Public gameplay listener (`:3000`) isolated from the localhost-only administration listener (`:3001`).
- **Optional Public Tunnelling:** Built-in `tunnl.gg` OpenSSH reverse tunnel integration (`output=json`, random or stable SSH-keyed URLs) plus manual tunnel support.
- **Local-First Persistence:** SQLite (WAL mode) for profiles, match history, aggregate statistics, custom coordinate maps, and API usage counters.
- **Demo Mode:** Synthetic test locations and interactive canvas panorama placeholder for development and automated testing without an API key.

## Quick Start

### Option A: Docker Compose

```bash
git clone <repository-url>
cd roamvane
docker compose up -d --build
```

- **Local Administration & Setup:** `http://127.0.0.1:3001`
- **Gameplay Application:** `http://localhost:3000`

Retrieve the installation-generated admin credential with `docker compose exec roamvane cat /app/data/admin.token`. It is stored locally and is not printed in application logs. Start with Demo Mode to test installation without Google requests.

### Option B: Native Installation

**Linux / macOS:**

```bash
./scripts/setup.sh
```

**Windows (PowerShell):**

```powershell
.\scripts\setup.ps1
```

## Documentation

Native setup requires Python 3.12+ and Node.js 22.13+ and starts the server after building. For later launches use `scripts/start.ps1` or `scripts/start.sh`. Read `data/admin.token` to unlock local setup. LAN binding changes require a restart; Docker also requires explicitly changing the gameplay port publication.

See the [`docs/`](docs/) directory for full architecture, design, protocol, security, compliance, and troubleshooting documentation:

- [Architecture](docs/architecture.md)
- [High-Level Design](docs/high-level-design.md)
- [Low-Level Design](docs/low-level-design.md)
- [Google Maps Setup](docs/google-maps-setup.md)
- [Multiplayer Guide](docs/multiplayer-guide.md)
- [Tunnelling with tunnl.gg](docs/tunneling.md)
- [Security Model](docs/security-model.md)
- [Compliance & Licensing](docs/compliance.md)
- [Deployment](docs/deployment.md)
- [Performance & Benchmarks](docs/performance.md)
- [Troubleshooting](docs/troubleshooting.md)

## License

MIT License — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
