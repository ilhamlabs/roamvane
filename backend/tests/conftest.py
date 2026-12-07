"""Isolated application services; no external provider requests."""

from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from app.bootstrap import AppContainer, build_container
from app.infrastructure.tunneling.tunnl_gg import FakeTunnelProvider
from app.shared.settings import ProcessSettings


@pytest.fixture
async def container(tmp_path: Path) -> AsyncIterator[AppContainer]:
    settings = ProcessSettings(
        data_dir=tmp_path / "data",
        public_host="127.0.0.1",
        public_port=3000,
        admin_host="127.0.0.1",
        admin_port=3001,
        demo_mode_default=True,
        log_level="WARNING",
        static_dir=None,
        room_ttl_seconds=60.0,
    )
    c = build_container(settings, tunnel_provider=FakeTunnelProvider())
    await c.startup()
    yield c
    await c.shutdown()
