"""Public gameplay REST API routes (mounted ONLY on gameplay listener)."""

from __future__ import annotations

import io
from typing import TYPE_CHECKING, Any

import segno
from app.application.dto import (
    CreateRoomCommand,
    JoinRoomCommand,
    PrepareRoundCommand,
    SubmitGuessCommand,
)
from app.domain.entities import PlayerSession
from app.domain.value_objects import GameMode, MovementMode
from app.infrastructure.security.tokens import detect_lan_ip
from app.presentation.http.schemas import (
    CreateRoomRequest,
    CreateSessionRequest,
    ImportCustomMapRequest,
    JoinRoomRequest,
    PrepareRoundRequest,
    ReserveUsageRequest,
    SubmitGuessRequest,
    UpdateProfileRequest,
    UpdateRoomSettingsRequest,
)
from fastapi import APIRouter, Header, HTTPException, Request, Response

if TYPE_CHECKING:
    from app.bootstrap import AppContainer


def create_public_router(container: AppContainer) -> APIRouter:
    router = APIRouter(prefix="/api/v1", tags=["gameplay"])

    async def _require_session(authorization: str | None) -> PlayerSession:
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(status_code=401, detail="Missing Bearer session token.")
        token = authorization.removeprefix("Bearer ").strip()
        session = await container.room_use_cases.get_session(token)
        if session is None:
            raise HTTPException(status_code=401, detail="Invalid or expired session token.")
        return session

    @router.get("/health")
    async def health() -> dict[str, Any]:
        cfg = await container.admin_use_cases.get_configuration()
        return {
            "status": "ok",
            "app": "Roamvane",
            "version": "0.1.0",
            "configured": container.settings.browser_keys_only
            or cfg.setup_completed
            or bool(cfg.maps_api_key)
            or cfg.demo_mode,
            "demo_mode": cfg.demo_mode,
        }

    @router.get("/bootstrap")
    async def bootstrap() -> dict[str, Any]:
        cfg = await container.admin_use_cases.get_configuration()
        tunnel = await container.admin_use_cases.get_tunnel_status()
        lan_ip = detect_lan_ip()
        return {
            "configured": container.settings.browser_keys_only
            or cfg.setup_completed
            or bool(cfg.maps_api_key)
            or cfg.demo_mode,
            "demo_mode": cfg.demo_mode,
            "browser_keys_only": container.settings.browser_keys_only,
            "maps_api_key": (
                cfg.maps_api_key
                if not cfg.demo_mode and not container.settings.browser_keys_only
                else None
            ),
            "network_mode": cfg.network_mode,
            "lan_enabled": cfg.lan_enabled,
            "lan_url": f"http://{lan_ip}:{cfg.public_port}" if cfg.lan_enabled else None,
            "tunnel_url": tunnel.public_url if tunnel.state == "RUNNING" else None,
            "admin_port": cfg.admin_port,
            "game_modes": [m.value for m in GameMode],
            "movement_modes": [m.value for m in MovementMode],
        }

    @router.post("/sessions")
    async def create_session(body: CreateSessionRequest) -> dict[str, Any]:
        session = await container.room_use_cases.create_session(body.display_name)
        return {
            "session_token": session.session_token,
            "reconnect_token": session.reconnect_token,
            "player_id": str(session.player_id),
            "display_name": session.display_name,
        }

    @router.get("/maps")
    async def list_maps() -> dict[str, Any]:
        maps = await container.profile_use_cases.list_maps()
        return {
            "maps": [
                {
                    "id": m.id,
                    "name": m.name,
                    "description": m.description,
                    "category": m.category,
                    "default_scale_km": m.default_scale_km,
                    "candidate_count": m.candidate_count,
                    "is_custom": m.is_custom,
                    "source_attribution": m.source_attribution,
                }
                for m in maps
            ]
        }

    @router.post("/custom-maps")
    async def import_custom_map(
        body: ImportCustomMapRequest, authorization: str | None = Header(default=None)
    ) -> dict[str, Any]:
        await _require_session(authorization)
        desc = await container.profile_use_cases.import_custom_map(
            map_id=body.map_id,
            name=body.name,
            description=body.description,
            default_scale_km=body.default_scale_km,
            source_attribution=body.source_attribution,
            raw_coordinates=[c.model_dump() for c in body.coordinates],
        )
        return {
            "map": {
                "id": desc.id,
                "name": desc.name,
                "description": desc.description,
                "category": desc.category,
                "default_scale_km": desc.default_scale_km,
                "candidate_count": desc.candidate_count,
                "is_custom": desc.is_custom,
                "source_attribution": desc.source_attribution,
            }
        }

    @router.post("/rooms")
    async def create_room(
        body: CreateRoomRequest,
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        room = await container.room_use_cases.create_room(
            CreateRoomCommand(
                host_player_id=str(session.player_id),
                host_display_name=session.display_name,
                mode=body.mode,
                map_id=body.map_id,
                round_count=body.round_count,
                round_duration_sec=body.round_duration_sec,
                movement_mode=body.movement_mode,
                max_players=body.max_players,
                auto_advance=body.auto_advance,
                is_multiplayer=body.is_multiplayer,
                seed=body.seed,
                team_scoring_rule=body.team_scoring_rule,
            )
        )
        ws_scheme = "wss" if request.url.scheme == "https" else "ws"
        host_header = request.headers.get("host", "localhost:3000")
        return {
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            ),
            "invite_token": room.invite_token,
            "ws_url": f"{ws_scheme}://{host_header}/ws/v1/rooms/{room.id}",
        }

    @router.post("/rooms/{code}/join")
    async def join_room(
        code: str,
        body: JoinRoomRequest,
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> dict[str, Any]:
        if authorization and authorization.startswith("Bearer "):
            session = await _require_session(authorization)
        else:
            session = await container.room_use_cases.create_session(body.display_name)
        room = await container.room_use_cases.join_room(
            JoinRoomCommand(
                room_code=code,
                invite_token=body.invite_token,
                player_id=str(session.player_id),
                display_name=body.display_name,
                team_id=body.team_id,
            )
        )
        ws_scheme = "wss" if request.url.scheme == "https" else "ws"
        host_header = request.headers.get("host", "localhost:3000")
        return {
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            ),
            "session_token": session.session_token,
            "reconnect_token": session.reconnect_token,
            "player_id": str(session.player_id),
            "ws_url": f"{ws_scheme}://{host_header}/ws/v1/rooms/{room.id}",
        }

    @router.get("/rooms/{room_id}")
    async def get_room(
        room_id: str, authorization: str | None = Header(default=None)
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        room = await container.room_use_cases.get_room(room_id, str(session.player_id))
        return {
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            )
        }

    @router.get("/rooms/{room_id}/qr")
    async def get_room_qr(
        room_id: str,
        request: Request,
        authorization: str | None = Header(default=None),
    ) -> Response:
        session = await _require_session(authorization)
        room = await container.room_use_cases.get_room(room_id, str(session.player_id))
        tunnel = await container.admin_use_cases.get_tunnel_status()
        cfg = await container.admin_use_cases.get_configuration()
        if tunnel.state == "RUNNING" and tunnel.public_url:
            base_url = tunnel.public_url
        elif cfg.lan_enabled:
            base_url = f"http://{detect_lan_ip()}:{cfg.public_port}"
        else:
            base_url = str(request.base_url).rstrip("/")
        join_url = f"{base_url}/join/{room.code}?t={room.invite_token}"
        qr = segno.make(join_url)
        buf = io.BytesIO()
        qr.save(buf, kind="svg", scale=4, xmldecl=False)
        return Response(content=buf.getvalue(), media_type="image/svg+xml")

    @router.post("/rooms/{room_id}/leave")
    async def leave_room(
        room_id: str, authorization: str | None = Header(default=None)
    ) -> dict[str, str]:
        session = await _require_session(authorization)
        await container.room_use_cases.leave_room(room_id, str(session.player_id))
        return {"status": "left"}

    @router.post("/rooms/{room_id}/start")
    async def start_match(
        room_id: str, authorization: str | None = Header(default=None)
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        room = await container.match_use_cases.start_match(room_id, str(session.player_id))
        return {
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            )
        }

    @router.put("/rooms/{room_id}/settings")
    async def update_room_settings(
        room_id: str,
        body: UpdateRoomSettingsRequest,
        authorization: str | None = Header(default=None),
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        room = await container.room_use_cases.update_settings(
            room_id, str(session.player_id), **body.model_dump(exclude_none=True)
        )
        return {
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            )
        }

    @router.post("/rooms/{room_id}/players/{target_player_id}/kick")
    async def kick_player(
        room_id: str,
        target_player_id: str,
        authorization: str | None = Header(default=None),
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        room = await container.room_use_cases.kick_player(
            room_id, str(session.player_id), target_player_id
        )
        return {
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            )
        }

    @router.post("/rooms/{room_id}/cancel")
    async def cancel_match(
        room_id: str,
        authorization: str | None = Header(default=None),
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        room = await container.match_use_cases.cancel_match(room_id, str(session.player_id))
        return {
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            )
        }

    @router.post("/rooms/{room_id}/rounds/prepare")
    async def prepare_round(
        room_id: str,
        body: PrepareRoundRequest,
        authorization: str | None = Header(default=None),
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        room = await container.match_use_cases.prepare_round(
            PrepareRoundCommand(
                room_id=room_id,
                player_id=str(session.player_id),
                round_id=body.round_id,
                pano_id=body.pano_id,
                actual_lat=body.actual_lat,
                actual_lng=body.actual_lng,
                heading=body.heading,
                pitch=body.pitch,
            )
        )
        return {
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            )
        }

    @router.post("/rooms/{room_id}/rounds/retry")
    async def retry_round_candidate(
        room_id: str, authorization: str | None = Header(default=None)
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        room = await container.match_use_cases.retry_round_candidate(
            room_id, str(session.player_id)
        )
        return {
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            )
        }

    @router.post("/rooms/{room_id}/rounds/guess")
    async def submit_guess(
        room_id: str,
        body: SubmitGuessRequest,
        authorization: str | None = Header(default=None),
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        room, round_completed = await container.match_use_cases.submit_guess(
            SubmitGuessCommand(
                room_id=room_id,
                player_id=str(session.player_id),
                round_id=body.round_id,
                lat=body.lat,
                lng=body.lng,
                is_final=body.is_final,
            )
        )
        return {
            "accepted": True,
            "round_completed": round_completed,
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            ),
        }

    @router.post("/rooms/{room_id}/rounds/next")
    async def advance_round(
        room_id: str, authorization: str | None = Header(default=None)
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        room = await container.match_use_cases.advance_round(room_id, str(session.player_id))
        return {
            "room": container.room_use_cases.serialize_room(
                room, viewer_player_id=str(session.player_id)
            )
        }

    @router.post("/usage/reserve")
    async def reserve_usage(
        body: ReserveUsageRequest, authorization: str | None = Header(default=None)
    ) -> dict[str, Any]:
        await _require_session(authorization)
        if container.settings.browser_keys_only:
            # Each browser talks directly to Google with its own key and billing project.
            return {
                "allowed": True,
                "demo_mode": False,
                "warning_triggered": False,
                "cutoff_reached": False,
                "monthly_used": 0,
                "monthly_cap": 0,
            }
        return await container.admin_use_cases.reserve_usage(sku=body.sku, count=body.count)

    @router.get("/matches/{match_id}/results")
    async def match_results(
        match_id: str,
        authorization: str | None = Header(default=None),
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        res = await container.profile_use_cases.get_match_results(match_id)
        if res is None:
            raise HTTPException(status_code=404, detail="Match not found.")
        if not any(row["player_id"] == str(session.player_id) for row in res["participants"]):
            raise HTTPException(status_code=403, detail="Only match participants can view results.")
        return res

    @router.get("/players/me/profile")
    async def get_profile(authorization: str | None = Header(default=None)) -> dict[str, Any]:
        session = await _require_session(authorization)
        return await container.profile_use_cases.get_profile(str(session.player_id))

    @router.put("/players/me/profile")
    async def update_profile(
        body: UpdateProfileRequest, authorization: str | None = Header(default=None)
    ) -> dict[str, Any]:
        session = await _require_session(authorization)
        profile = await container.profile_use_cases.update_profile(
            str(session.player_id),
            display_name=body.display_name,
            preferred_theme=body.preferred_theme,
            preferred_map_id=body.preferred_map_id,
            preferred_movement=body.preferred_movement.value,
            avatar_color=body.avatar_color,
        )
        session.display_name = str(profile["display_name"])
        await container.session_repo.save_session(session)
        return profile

    @router.get("/players/me/statistics")
    async def get_statistics(authorization: str | None = Header(default=None)) -> dict[str, Any]:
        session = await _require_session(authorization)
        return await container.profile_use_cases.get_statistics(str(session.player_id))

    return router
