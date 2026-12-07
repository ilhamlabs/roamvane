"""System clock and cryptographically backed RNG adapters."""

from __future__ import annotations

import random
import secrets
import time
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

from app.application.ports import Clock, RandomNumberGenerator

_ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"


class SystemClock(Clock):
    def monotonic(self) -> float:
        return time.monotonic()

    def epoch_ms(self) -> int:
        return int(time.time() * 1000)

    def today_iso(self) -> str:
        return datetime.now(UTC).date().isoformat()

    def month_iso(self) -> str:
        return datetime.now(UTC).strftime("%Y-%m")


class SecureRandomNumberGenerator(RandomNumberGenerator):
    def choice(self, seq: Sequence[Any], *, seed_rng: Any | None = None) -> Any:
        if seed_rng is not None and isinstance(seed_rng, random.Random):
            return seed_rng.choice(seq)
        return secrets.choice(seq)

    def token_hex(self, nbytes: int = 16) -> str:
        return secrets.token_hex(nbytes)

    def room_code(self) -> str:
        return "".join(secrets.choice(_ROOM_CODE_ALPHABET) for _ in range(6))
