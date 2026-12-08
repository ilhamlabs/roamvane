"""Local administration REST API routes (mounted ONLY on 127.0.0.1:3001)."""

from __future__ import annotations

import asyncio
import sqlite3
import tempfile
from dataclasses import asdict
from pathlib import Path
from typing import TYPE_CHECKING, Any, BinaryIO

from app.application.use_cases import mask_api_key
from app.infrastructure.security.tokens import detect_lan_ip, verify_admin_token
from app.presentation.http.schemas import (
    AdminAuthSessionRequest,
    AdminMapsConfigRequest,
    AdminNetworkConfigRequest,
    AdminStartTunnelRequest,
    AdminValidateKeyRequest,
)
from fastapi import APIRouter, File, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

if TYPE_CHECKING:
    from app.bootstrap import AppContainer


def _copy_backup(source: BinaryIO, destination: Path) -> None:
    total = 0
    with destination.open("wb") as target:
        while chunk := source.read(1024 * 1024):
            total += len(chunk)
            if total > 64 * 1024 * 1024:
                raise HTTPException(status_code=413, detail="Backup exceeds 64 MB.")
            target.write(chunk)


def create_admin_router(container: AppContainer) -> APIRouter:
    router = APIRouter(prefix="/api/v1/admin", tags=["administration"])

    @router.get("/health")
    async def admin_health() -> dict[str, Any]:
        return {"status": "ok", "listener": "admin"}

    @router.post("/auth/session")
    async def create_admin_session(
        body: AdminAuthSessionRequest, response: Response
    ) -> dict[str, bool]:
        if not verify_admin_token(container.admin_token, body.admin_token):
            raise HTTPException(status_code=401, detail="Invalid administration token.")
        response.set_cookie(
            key="roamvane_admin_session",
            value=container.admin_token,
            httponly=True,
            samesite="strict",
            path="/",
        )
        return {"authenticated": True}

    @router.get("/configuration")
    async def get_configuration() -> dict[str, Any]:
        cfg = await container.admin_use_cases.get_configuration()
        tunnel = await container.admin_use_cases.get_tunnel_status()
        ssh_ok = await container.tunnel_provider.health_check()
        return {
            "has_api_key": bool(cfg.maps_api_key),
            "masked_api_key": mask_api_key(cfg.maps_api_key),
            "demo_mode": cfg.demo_mode,
            "network_mode": cfg.network_mode,
            "lan_enabled": cfg.lan_enabled,
            "lan_ip": detect_lan_ip(),
            "public_port": cfg.public_port,
            "admin_port": cfg.admin_port,
            "street_view_monthly_cap": cfg.street_view_monthly_cap,
            "dynamic_maps_monthly_cap": cfg.dynamic_maps_monthly_cap,
            "warning_threshold_pct": cfg.warning_threshold_pct,
            "cutoff_threshold_pct": cfg.cutoff_threshold_pct,
            "retention_days": cfg.retention_days,
            "setup_completed": cfg.setup_completed,
            "tunnel_prefer_stable": cfg.tunnel_prefer_stable,
            "ssh_available": ssh_ok,
            "tunnel": asdict(tunnel),
        }

    @router.put("/maps/configuration")
    async def update_maps_configuration(body: AdminMapsConfigRequest) -> dict[str, Any]:
        if container.settings.browser_keys_only and body.maps_api_key:
            raise HTTPException(
                status_code=400,
                detail="This installation uses browser-only keys. Save your key in game settings.",
            )
        cfg = await container.admin_use_cases.configure_maps(
            maps_api_key=body.maps_api_key,
            clear_key=body.clear_key,
            demo_mode=body.demo_mode,
            street_view_monthly_cap=body.street_view_monthly_cap,
            dynamic_maps_monthly_cap=body.dynamic_maps_monthly_cap,
            warning_threshold_pct=body.warning_threshold_pct,
            cutoff_threshold_pct=body.cutoff_threshold_pct,
            setup_completed=body.setup_completed,
            retention_days=body.retention_days,
        )
        return {
            "has_api_key": bool(cfg.maps_api_key),
            "masked_api_key": mask_api_key(cfg.maps_api_key),
            "demo_mode": cfg.demo_mode,
            "setup_completed": cfg.setup_completed,
        }

    @router.post("/maps/validate")
    async def validate_maps_key(body: AdminValidateKeyRequest) -> dict[str, Any]:
        valid, message = container.admin_use_cases.validate_key_format(body.maps_api_key)
        return {"format_valid": valid, "message": message}

    @router.put("/network")
    async def update_network(body: AdminNetworkConfigRequest) -> dict[str, Any]:
        cfg = await container.admin_use_cases.update_network(
            network_mode=body.network_mode,
            lan_enabled=body.lan_enabled,
            tunnel_prefer_stable=body.tunnel_prefer_stable,
        )
        return {
            "network_mode": cfg.network_mode,
            "lan_enabled": cfg.lan_enabled,
            "lan_ip": detect_lan_ip(),
            "public_port": cfg.public_port,
            "tunnel_prefer_stable": cfg.tunnel_prefer_stable,
        }

    @router.post("/tunnel/start")
    async def start_tunnel(body: AdminStartTunnelRequest) -> dict[str, Any]:
        status = await container.admin_use_cases.start_tunnel(
            host_approved=body.host_approved, prefer_stable=body.prefer_stable
        )
        return {"tunnel": asdict(status)}

    @router.post("/tunnel/stop")
    async def stop_tunnel() -> dict[str, Any]:
        status = await container.admin_use_cases.stop_tunnel()
        return {"tunnel": asdict(status)}

    @router.get("/tunnel/status")
    async def tunnel_status() -> dict[str, Any]:
        status = await container.admin_use_cases.get_tunnel_status()
        return {"tunnel": asdict(status)}

    @router.get("/usage")
    async def get_usage() -> dict[str, Any]:
        snap = await container.admin_use_cases.get_usage_snapshot()
        return {
            "usage": asdict(snap),
            "disclaimer": (
                "Application counters are local estimates only, not authoritative Google billing "
                "records. Always verify quotas and budget alerts in Google Cloud Console."
            ),
        }

    @router.post("/backup")
    async def create_backup() -> FileResponse:
        backup_dir = container.settings.data_dir / "backups"
        backup_dir.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=backup_dir, suffix=".sqlite", delete=False) as tmp:
            backup_path = Path(tmp.name)
        await container.db.create_backup_file(backup_path)
        return FileResponse(
            path=backup_path,
            filename="roamvane_backup.sqlite",
            media_type="application/octet-stream",
            background=BackgroundTask(backup_path.unlink, missing_ok=True),
        )

    @router.post("/restore")
    async def restore_backup(file: UploadFile = File(...)) -> dict[str, str]:  # noqa: B008
        with tempfile.NamedTemporaryFile(delete=False, suffix=".sqlite") as tmp:
            tmp_path = Path(tmp.name)
        try:
            await asyncio.to_thread(_copy_backup, file.file, tmp_path)
            await container.db.restore_from_file(tmp_path)
            container.config_repo.invalidate_cache()
            container.session_repo.clear()
        except (ValueError, OSError, sqlite3.Error) as exc:
            raise HTTPException(status_code=422, detail="Invalid or incompatible backup.") from exc
        finally:
            tmp_path.unlink(missing_ok=True)
            await file.close()
        return {"status": "restored"}

    @router.get("/export")
    async def export_data() -> dict[str, Any]:
        return await container.admin_use_cases.export_data()

    @router.delete("/data")
    async def delete_all_data() -> dict[str, str]:
        await container.match_use_cases.shutdown()
        for room in await container.room_repo.list_all():
            await container.room_repo.delete(room.id)
        await container.admin_use_cases.delete_all_data()
        container.session_repo.clear()
        return {"status": "deleted"}

    return router
