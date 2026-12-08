# Roamvane

**Explore anywhere. Guess everywhere.**

Roamvane is an open-source geography guessing game powered by your own Google Maps API key and Google Street View. Clone the repository and run it locally, natively or in Docker. No Roamvane account or hosted service is required. Real Street View requires your own Google billing account; the included demo runs without a key.

This is a development release candidate. See [verification and remaining release checks](docs/release-status.md) for tested features and platform limitations.

> **Disclaimer:** Roamvane is an independent open-source project and is not affiliated with, endorsed by, or sponsored by Google LLC or GeoGuessr AB. Google Maps imagery and platform data remain subject to Google Maps Platform Terms of Service. The MIT license applies only to Roamvane's original source code.

## Features

- **Single-Player Modes:** Classic (5 rounds, 25,000 max score), Quick Play, Country Challenge, and Practice (untimed, unlimited rounds).
- **Multiplayer Modes:** Private Classic (LAN or public via `tunnl.gg`), Duels, Team Duels, Battle Royale, and deterministic Challenge Mode.
- **Movement Rules:** Moving, No Move, and No Move / No Pan / No Zoom (NMPZ).
- **One More Round:** Remembered game setup, destination shuffle, an always-visible play button on phones, animated round reveals, score copying, and one-click solo or squad rematches.
- **Bring Your Own Key (BYOK):** Save your Google Maps key in your browser's localStorage, with an in-app Google Console guide and a copyable website referrer. Browser-only mode never stores or shares keys through the server. Local administration also supports a shared host key and usage cutoffs.
- **Dual-Listener Security Architecture:** Public gameplay listener (`:3000`) isolated from the localhost-only administration listener (`:3001`).
- **Optional Public Tunnelling:** Built-in `tunnl.gg` OpenSSH reverse tunnel integration (`output=json`, random or stable SSH-keyed URLs) plus manual tunnel support.
- **Local-First Persistence:** SQLite (WAL mode) for profiles, match history, aggregate statistics, custom coordinate maps, and API usage counters.
- **Demo Mode:** Synthetic test locations and interactive canvas panorama placeholder for development and automated testing without an API key.

## Run locally

```bash
git clone https://github.com/ilhamlabs/roamvane.git
cd roamvane
```

### Option A: Docker Compose

Requires Docker with Docker Compose.

```bash
docker compose up -d --build
```

- **Local Administration & Setup:** `http://127.0.0.1:3001`
- **Gameplay Application:** `http://localhost:3000`

Open gameplay and choose **Add your Maps key**. The Docker image uses browser-only keys by default; no admin token is needed to play. Your key stays in this browser's localStorage and is sent directly to Google. The [Google Maps setup guide](docs/google-maps-setup.md) explains how to generate a key and authorize localhost.

For installation administration, retrieve the generated credential with `docker compose exec roamvane cat /app/data/admin.token`. It is stored locally and is not printed in application logs. Start with Demo Mode to test installation without Google requests.

### Option B: Native Installation

Requires Python 3.12+, Node.js 22.13+, and npm. Run these commands from the cloned repository. Browser-only mode keeps Maps keys on each player's device.

**Linux / macOS:**

```bash
export ROAMVANE_BROWSER_KEYS_ONLY=true
./scripts/setup.sh
```

**Windows (PowerShell):**

```powershell
$env:ROAMVANE_BROWSER_KEYS_ONLY = "true"
.\scripts\setup.ps1
```

Setup installs dependencies, builds the frontend, and starts the app at `http://localhost:3000`. Add your Maps key in the game to begin.

For later launches in a new terminal:

```bash
ROAMVANE_BROWSER_KEYS_ONLY=true ./scripts/start.sh
```

```powershell
$env:ROAMVANE_BROWSER_KEYS_ONLY = "true"
.\scripts\start.ps1
```

Local administration is available at `http://127.0.0.1:3001`. Read `data/admin.token` to unlock it, enable Demo Mode, manage backups, or configure LAN multiplayer. Set `ROAMVANE_BROWSER_KEYS_ONLY=false` to use the local-admin wizard for a shared host key. LAN binding changes require a restart; Docker also requires explicitly changing the gameplay port publication.

## Documentation

See the [`docs/`](docs/) directory for full architecture, design, protocol, security, compliance, and troubleshooting documentation:

- [Architecture](docs/architecture.md)
- [High-Level Design](docs/high-level-design.md)
- [Low-Level Design](docs/low-level-design.md)
- [Google Maps Setup](docs/google-maps-setup.md)
- [Multiplayer Guide](docs/multiplayer-guide.md)
- [Tunnelling with tunnl.gg](docs/tunneling.md)
- [Security Model](docs/security-model.md)
- [Compliance & Licensing](docs/compliance.md)
- [Local installation & self-hosting](docs/deployment.md)
- [Performance & Benchmarks](docs/performance.md)
- [Troubleshooting](docs/troubleshooting.md)

## License

MIT License — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
