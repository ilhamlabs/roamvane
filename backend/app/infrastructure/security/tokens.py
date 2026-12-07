"""Admin token lifecycle, origin/host validation, rate limiting, and LAN IP detection."""

from __future__ import annotations

import contextlib
import hmac
import secrets
import socket
import time
from collections import OrderedDict, deque
from pathlib import Path


def load_or_create_admin_token(data_dir: Path) -> str:
    data_dir.mkdir(parents=True, exist_ok=True)
    token_path = data_dir / "admin.token"
    if token_path.exists():
        token = token_path.read_text(encoding="utf-8").strip()
        if len(token) >= 32:
            return token
    token = secrets.token_urlsafe(32)
    token_path.write_text(token, encoding="utf-8")
    with contextlib.suppress(OSError):
        token_path.chmod(0o600)
    return token


def verify_admin_token(expected: str, provided: str | None) -> bool:
    if not provided:
        return False
    return hmac.compare_digest(expected, provided)


def detect_lan_ip() -> str:
    """Detects the primary outbound LAN IPv4 address without sending network traffic."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("192.0.2.1", 80))
        ip = str(sock.getsockname()[0])
        return ip
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


class SlidingWindowRateLimiter:
    """Lightweight in-memory per-IP rate limiter."""

    def __init__(self, *, max_requests: int = 120, window_seconds: float = 60.0) -> None:
        self._max = max_requests
        self._window = window_seconds
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self._window
        while self._hits and next(iter(self._hits.values()))[-1] <= cutoff:
            self._hits.popitem(last=False)
        bucket = self._hits.get(key)
        if bucket is None:
            if len(self._hits) >= 10_000:
                return False
            bucket = deque()
            self._hits[key] = bucket
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= self._max:
            return False
        bucket.append(now)
        self._hits.move_to_end(key)
        return True
