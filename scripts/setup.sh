#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "[Roamvane] Checking prerequisites..."
command -v python3 >/dev/null 2>&1 || { echo "Python 3.12+ is required."; exit 1; }
command -v node >/dev/null 2>&1 || { echo "Node.js 22.13+ is required to build the frontend."; exit 1; }
command -v npm >/dev/null 2>&1 || { echo "npm is required to build the frontend."; exit 1; }
python3 -c 'import sys; assert sys.version_info >= (3,12), "Python 3.12+ is required"'
node -e 'const [major,minor]=process.versions.node.split(".").map(Number); if (major<22 || (major===22 && minor<13)) process.exit(1)'

if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi

.venv/bin/python -m pip install -r backend/requirements-runtime.lock
.venv/bin/python -m pip install --no-deps -e "./backend"

echo "[Roamvane] Building frontend..."
(cd frontend && npm ci && npm run build)

mkdir -p data
echo "[Roamvane] Setup complete. Starting http://localhost:3000 and http://127.0.0.1:3001/setup"
exec bash ./scripts/start.sh
