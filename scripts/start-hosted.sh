#!/usr/bin/env sh
# Managed-hosting entry point; native local launches use start.sh instead.
set -eu

ROAMVANE_ROOT="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$ROAMVANE_ROOT"

echo "Starting Roamvane hosted runtime..."
if [ ! -x .venv/bin/python ]; then
  echo "Python environment is missing. Run npm run build before starting." >&2
  exit 1
fi

# The provider's public hostname is not a socket bind address.
export ROAMVANE_PUBLIC_HOST=0.0.0.0
export ROAMVANE_ADMIN_HOST=127.0.0.1
export PYTHONUNBUFFERED=1
export PYTHONDONTWRITEBYTECODE=1

exec .venv/bin/python -u -m app.main
