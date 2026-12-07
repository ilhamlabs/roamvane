# Deployment Guide

## Method A: Docker Compose (Recommended)

```bash
git clone <repository-url>
cd roamvane
docker compose up -d --build
```

- **Administration (`127.0.0.1` only):** `http://127.0.0.1:3001`
- **Gameplay:** `http://localhost:3000`
- **Persistent Data:** Stored in the `roamvane_data` Docker volume (`/app/data`).

The production image uses a multi-stage build (`node:22-alpine` for Vite build -> `python:3.13-slim` runtime with `openssh-client`, non-root `roamvane` user, no Node.js at runtime).

## Method B: Native Installation

### Windows (PowerShell)
```powershell
.\scripts\setup.ps1
.\scripts\start.ps1
```

### Linux / macOS
```bash
./scripts/setup.sh
./scripts/start.sh
```

## Platform Notes
- **Windows:** Requires Python 3.12+, Node.js 22.13+ (build time), and built-in Windows OpenSSH Client if using `tunnl.gg`.
- **Linux / Docker:** SQLite WAL mode requires a local filesystem supporting shared memory/file locking (avoid NFS for `/app/data`).

## Administration and data

The native credential is in `data/admin.token` (or ROAMVANE_DATA_DIR). Docker:
`docker compose exec roamvane cat /app/data/admin.token`. Application logs print
only this path. Open the admin root to enter the setup wizard, or `/settings` for
configuration, estimates, backup/restore and export. Native setup starts the
application; start scripts are for subsequent launches.

Both Compose publications bind host loopback. Inside the container both listeners
must bind 0.0.0.0 for Docker port forwarding; this does not authorize exposing the
admin port beyond host loopback. Never change its publication to 3001:3001.
LAN access additionally requires changing only gameplay publication to 3000:3000,
explicitly enabling LAN, restarting, and allowing TCP 3000 in the host firewall.

ROAMVANE_ALLOWED_HOSTS accepts comma-separated exact hostnames for LAN DNS aliases
or manual reverse proxies. No wildcards. The active managed tunnel hostname is
allowed while it runs; the detected LAN address is allowed after LAN opt-in.
ROAMVANE_ALLOWED_ORIGINS can explicitly permit a development origin such as
http://localhost:5173; it does not enable cross-origin admin requests.
Native scripts use exported environment variables, not automatic .env loading.
Compose reads its own .env substitution as usual.

Backups contain settings and credentials. Restore accepts only matching schema
versions and verified SQLite integrity. Preserve the data volume when upgrading.
The runtime image contains Python and OpenSSH, not Node.js. The Python wheel
packages both dataset/provenance files and migrations, so an installed wheel can
start independently of a repository checkout.
