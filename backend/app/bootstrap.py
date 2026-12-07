"""Explicit composition root wiring both public and admin FastAPI applications."""

from __future__ import annotations

import asyncio
import contextlib
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.application.ports import TunnelProvider
from app.application.use_cases import (
    AdminUseCases,
    MatchUseCases,
    ProfileUseCases,
    RoomLockManager,
    RoomUseCases,
)
from app.domain.events import DomainEvent
from app.infrastructure.configuration.clock_rng import SecureRandomNumberGenerator, SystemClock
from app.infrastructure.locations.catalog import BuiltInLocationCatalog
from app.infrastructure.messaging.event_bus import WebSocketHub
from app.infrastructure.persistence.memory.room_repo import (
    InMemoryRoomRepository,
)
from app.infrastructure.persistence.sqlite.database import DatabaseManager
from app.infrastructure.persistence.sqlite.identity_sessions import SqliteIdentitySessions
from app.infrastructure.persistence.sqlite.repositories import (
    SqliteConfigurationRepository,
    SqliteCustomMapStore,
    SqliteMatchRepository,
    SqliteStatisticsRepository,
)
from app.infrastructure.security.tokens import (
    SlidingWindowRateLimiter,
    load_or_create_admin_token,
)
from app.infrastructure.tunneling.tunnl_gg import TunnlGGAdapter
from app.presentation.http.routes.admin import create_admin_router
from app.presentation.http.routes.public import create_public_router
from app.presentation.middleware.security import (
    install_admin_guard,
    install_exception_handlers,
    install_public_guard,
    install_rate_limit,
    install_security_headers,
    secure_html,
)
from app.presentation.websocket.room_ws import create_ws_router
from app.shared.settings import ProcessSettings


@dataclass
class AppContainer:
    settings: ProcessSettings
    admin_token: str
    db: DatabaseManager
    clock: SystemClock
    rng: SecureRandomNumberGenerator
    config_repo: SqliteConfigurationRepository
    room_repo: InMemoryRoomRepository
    session_repo: SqliteIdentitySessions
    match_repo: SqliteMatchRepository
    stats_repo: SqliteStatisticsRepository
    location_catalog: BuiltInLocationCatalog
    tunnel_provider: TunnelProvider
    ws_hub: WebSocketHub
    lock_manager: RoomLockManager
    room_use_cases: RoomUseCases
    match_use_cases: MatchUseCases
    admin_use_cases: AdminUseCases
    profile_use_cases: ProfileUseCases
    rate_limiter: SlidingWindowRateLimiter
    _maintenance_task: asyncio.Task[None] | None = None

    async def allowed_hosts(self) -> set[str]:
        from urllib.parse import urlparse

        from app.infrastructure.security.tokens import detect_lan_ip

        hosts = set(self.settings.allowed_public_hosts)
        cfg = await self.admin_use_cases.get_configuration()
        if cfg.lan_enabled:
            hosts.add(detect_lan_ip())
        tunnel = await self.tunnel_provider.get_status()
        if tunnel.public_url and tunnel.state == "RUNNING":
            hosts.add(urlparse(tunnel.public_url).hostname or "")
        return hosts

    async def startup(self) -> None:
        await self.db.initialize()
        cfg = await self.admin_use_cases.get_configuration()
        await self.stats_repo.prune_history(cfg.retention_days)
        self.room_repo.start_reaper()

        async def maintain_history() -> None:
            while True:
                await asyncio.sleep(3600)
                current = await self.admin_use_cases.get_configuration()
                await self.stats_repo.prune_history(current.retention_days)

        self._maintenance_task = asyncio.create_task(maintain_history())

    async def shutdown(self) -> None:
        if self._maintenance_task is not None:
            self._maintenance_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._maintenance_task
            self._maintenance_task = None
        await self.ws_hub.shutdown()
        await self.match_use_cases.shutdown()
        await self.room_repo.stop_reaper()
        await self.tunnel_provider.stop_tunnel()
        await self.db.close()


def build_container(
    settings: ProcessSettings,
    *,
    tunnel_provider: TunnelProvider | None = None,
) -> AppContainer:
    migrations_dir = Path(__file__).resolve().parents[1] / "migrations"
    if not migrations_dir.is_dir():
        migrations_dir = Path(sys.prefix) / "share" / "roamvane" / "migrations"
    if not list(migrations_dir.glob("*.sql")):
        raise RuntimeError("Roamvane database migrations are missing from the installation.")
    db = DatabaseManager(settings.data_dir / "roamvane.db", migrations_dir)
    admin_token = load_or_create_admin_token(settings.data_dir)
    clock = SystemClock()
    rng = SecureRandomNumberGenerator()
    config_repo = SqliteConfigurationRepository(db, demo_mode_default=settings.demo_mode_default)
    room_repo = InMemoryRoomRepository(clock=clock, room_ttl_seconds=settings.room_ttl_seconds)
    session_repo = SqliteIdentitySessions(db)
    match_repo = SqliteMatchRepository(db)
    stats_repo = SqliteStatisticsRepository(db)
    custom_map_store = SqliteCustomMapStore(db)
    location_catalog = BuiltInLocationCatalog(
        rng=rng, custom_map_store=custom_map_store, urban_fraction=settings.candidate_urban_fraction
    )
    tunnel: TunnelProvider = tunnel_provider or TunnlGGAdapter(
        known_hosts_file=settings.data_dir / "ssh_known_hosts"
    )
    ws_hub = WebSocketHub()
    lock_manager = RoomLockManager()

    async def _publish(event: DomainEvent, target_player_id: str | None) -> None:
        await ws_hub.publish(event, target_player_id=target_player_id)
        if event.event_type == "PLAYER_LEFT" and event.payload.get("player_id"):
            await ws_hub.disconnect_player(event.room_id, str(event.payload["player_id"]))

    room_uc = RoomUseCases(
        room_repo=room_repo,
        session_repo=session_repo,
        location_provider=location_catalog,
        clock=clock,
        rng=rng,
        lock_manager=lock_manager,
        publish_event=_publish,
        max_active_rooms=settings.max_active_rooms,
    )
    match_uc = MatchUseCases(
        room_repo=room_repo,
        match_repo=match_repo,
        location_provider=location_catalog,
        clock=clock,
        rng=rng,
        lock_manager=lock_manager,
        publish_event=_publish,
    )

    async def _release_room(room_id: str) -> None:
        await match_uc.release_room(room_id)
        await ws_hub.release_room(room_id)

    room_repo.on_delete = _release_room
    admin_uc = AdminUseCases(
        config_repo=config_repo,
        stats_repo=stats_repo,
        tunnel_provider=tunnel,
        clock=clock,
    )
    profile_uc = ProfileUseCases(
        stats_repo=stats_repo,
        match_repo=match_repo,
        location_provider=location_catalog,
    )

    return AppContainer(
        settings=settings,
        admin_token=admin_token,
        db=db,
        clock=clock,
        rng=rng,
        config_repo=config_repo,
        room_repo=room_repo,
        session_repo=session_repo,
        match_repo=match_repo,
        stats_repo=stats_repo,
        location_catalog=location_catalog,
        tunnel_provider=tunnel,
        ws_hub=ws_hub,
        lock_manager=lock_manager,
        room_use_cases=room_uc,
        match_use_cases=match_uc,
        admin_use_cases=admin_uc,
        profile_use_cases=profile_uc,
        rate_limiter=SlidingWindowRateLimiter(max_requests=240, window_seconds=60.0),
    )


def _mount_static_spa(app: FastAPI, static_dir: Path | None) -> None:
    if static_dir is None or not static_dir.is_dir():
        return
    assets_dir = static_dir / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    index_file = static_dir / "index.html"
    resolved_root = static_dir.resolve()

    @app.get("/{full_path:path}", include_in_schema=False, response_model=None)
    async def _spa_fallback(full_path: str) -> FileResponse | HTMLResponse:
        if full_path.startswith("api/") or full_path.startswith("ws/"):
            raise HTTPException(status_code=404, detail="Not found")
        if full_path:
            candidate = (resolved_root / full_path).resolve()
            if (
                resolved_root in candidate.parents
                and candidate.is_file()
                and candidate != index_file.resolve()
            ):
                return FileResponse(candidate)
        if index_file.is_file():
            return secure_html(index_file.read_text(encoding="utf-8"))
        raise HTTPException(status_code=404, detail="Frontend build not found")


def create_public_app(container: AppContainer, *, manage_lifecycle: bool = False) -> FastAPI:
    @asynccontextmanager
    async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if manage_lifecycle:
            await container.startup()
        try:
            yield
        finally:
            if manage_lifecycle:
                await container.shutdown()

    app = FastAPI(
        title="Roamvane Gameplay API",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
        openapi_url="/api/v1/openapi.json",
        lifespan=_lifespan,
    )
    install_security_headers(app)
    install_public_guard(app, container.allowed_hosts, container.settings.allowed_origins)
    install_rate_limit(app, container.rate_limiter)
    install_exception_handlers(app)
    app.include_router(create_public_router(container))
    app.include_router(create_ws_router(container))
    _mount_api_docs(app, "/api/v1")
    _mount_static_spa(app, container.settings.static_dir)
    return app


def create_admin_app(container: AppContainer, *, manage_lifecycle: bool = False) -> FastAPI:
    @asynccontextmanager
    async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if manage_lifecycle:
            await container.startup()
        try:
            yield
        finally:
            if manage_lifecycle:
                await container.shutdown()

    app = FastAPI(
        title="Roamvane Local Administration API",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
        openapi_url="/api/v1/admin/openapi.json",
        lifespan=_lifespan,
    )
    install_security_headers(app)
    install_admin_guard(app, admin_token=container.admin_token)
    install_rate_limit(app, container.rate_limiter)
    install_exception_handlers(app)
    app.include_router(create_admin_router(container))
    _mount_api_docs(app, "/api/v1/admin")
    _mount_static_spa(app, container.settings.static_dir)
    return app


def _mount_api_docs(app: FastAPI, prefix: str) -> None:
    @app.get(f"{prefix}/docs", include_in_schema=False)
    async def _docs() -> HTMLResponse:
        html = get_swagger_ui_html(openapi_url=f"{prefix}/openapi.json", title=app.title)
        return secure_html(bytes(html.body).decode())
