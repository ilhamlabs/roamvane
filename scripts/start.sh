#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -d ".venv" ]; then
  echo "Virtual environment missing. Run ./scripts/setup.sh first."
  exit 1
fi

export PYTHONPATH="$ROOT_DIR/backend"
exec .venv/bin/python -m app.main
