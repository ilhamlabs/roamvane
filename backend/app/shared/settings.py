"""Runtime process settings loaded from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True, slots=True)
class ProcessSettings:
    data_dir: Path
    public_host: str
    public_port: int
    admin_host: str
    admin_port: int
    demo_mode_default: bool
    log_level: str
    static_dir: Path | None
    room_ttl_seconds: float = 7200.0
    max_active_rooms: int = 100
    allowed_public_hosts: tuple[str, ...] = ("localhost", "127.0.0.1", "::1", "testserver")
    allowed_origins: tuple[str, ...] = ()
    candidate_urban_fraction: float = 0.65
    browser_keys_only: bool = False

    def __post_init__(self) -> None:
        if not (1 <= self.public_port <= 65535 and 1 <= self.admin_port <= 65535):
            raise ValueError("Listener ports must be between 1 and 65535.")
        if self.public_port == self.admin_port:
            raise ValueError("Gameplay and administration must use different ports.")
        if self.room_ttl_seconds <= 0 or self.max_active_rooms < 1:
            raise ValueError("Room lifetime and maximum active rooms must be positive.")
        if not 0 <= self.candidate_urban_fraction <= 1:
            raise ValueError("Urban candidate fraction must be between zero and one.")
        if not self.allowed_public_hosts or any("*" in host for host in self.allowed_public_hosts):
            raise ValueError("Configure explicit gameplay hostnames without wildcards.")

    @classmethod
    def from_env(cls) -> ProcessSettings:
        raw_data_dir = os.getenv("ROAMVANE_DATA_DIR", "./data")
        data_dir = Path(raw_data_dir).resolve()
        static_env = os.getenv("ROAMVANE_STATIC_DIR")
        static_dir = Path(static_env).resolve() if static_env else None
        if static_dir is None:
            candidate = Path(__file__).resolve().parents[3] / "frontend" / "dist"
            if candidate.is_dir():
                static_dir = candidate

        return cls(
            data_dir=data_dir,
            public_host=os.getenv("ROAMVANE_PUBLIC_HOST", "127.0.0.1"),
            public_port=int(os.getenv("ROAMVANE_PUBLIC_PORT", "3000")),
            admin_host=os.getenv("ROAMVANE_ADMIN_HOST", "127.0.0.1"),
            admin_port=int(os.getenv("ROAMVANE_ADMIN_PORT", "3001")),
            demo_mode_default=os.getenv("ROAMVANE_DEMO_MODE", "false").lower() == "true",
            browser_keys_only=os.getenv("ROAMVANE_BROWSER_KEYS_ONLY", "false").lower() == "true",
            log_level=os.getenv("ROAMVANE_LOG_LEVEL", "INFO").upper(),
            static_dir=static_dir,
            allowed_public_hosts=tuple(
                h.strip().lower()
                for h in os.getenv("ROAMVANE_ALLOWED_HOSTS", "localhost,127.0.0.1,::1").split(",")
                if h.strip()
            ),
            allowed_origins=tuple(
                o.strip() for o in os.getenv("ROAMVANE_ALLOWED_ORIGINS", "").split(",") if o.strip()
            ),
            candidate_urban_fraction=float(os.getenv("ROAMVANE_URBAN_FRACTION", "0.65")),
            max_active_rooms=int(os.getenv("ROAMVANE_MAX_ACTIVE_ROOMS", "100")),
            room_ttl_seconds=float(os.getenv("ROAMVANE_ROOM_TTL_SECONDS", "7200")),
        )
