"""Authoritative FastAPI WebSocket endpoint for multiplayer rooms."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from app.application.dto import JoinRoomCommand, SubmitGuessCommand
from app.domain.exceptions import DomainError
from app.infrastructure.security.tokens import SlidingWindowRateLimiter
from app.presentation.http.schemas import SubmitGuessRequest, UpdateRoomSettingsRequest
from app.presentation.middleware.security import origin_allowed, request_hostname
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field, ValidationError
from starlette.websockets import WebSocketState

MAX_WS_BYTES = 16 * 1024
logger = logging.getLogger(__name__)


class WsEnvelope(BaseModel):
    v: int = 1
    type: str = Field(min_length=1, max_length=48)
    msg_id: str = Field(default="", max_length=64)
    room_id: str = Field(default="", max_length=64)
    round_id: str | None = Field(default=None, max_length=64)
    seq: int = Field(ge=1, strict=True)
    ts_ms: int = Field(default=0, ge=0)
    payload: dict[str, Any] = Field(default_factory=dict)


def _is_origin_allowed(origin: str | None, host_header: str | None, tunnel_url: str | None) -> bool:
    allowed = {f"http://{host_header}", f"https://{host_header}"}
    if tunnel_url:
        allowed.add(tunnel_url)
    return origin_allowed(origin, allowed)


def create_ws_router(container: Any) -> APIRouter:
    router = APIRouter()

    @router.websocket("/ws/v1/rooms/{room_id}")
    async def room_websocket(
        websocket: WebSocket,
        room_id: str,
        token: str = Query(default=""),
        reconnect_token: str = Query(default=""),
    ) -> None:
        tunnel_info = await container.admin_use_cases.get_tunnel_status()
        origin = websocket.headers.get("origin")
        host_header = websocket.headers.get("host")
        if request_hostname(host_header or "") not in await container.allowed_hosts() or not (
            _is_origin_allowed(origin, host_header, tunnel_info.public_url)
            or origin in container.settings.allowed_origins
        ):
            await websocket.close(code=4403, reason="Origin not allowed")
            return

        session = None
        if token:
            session = await container.session_repo.get_by_token(token)
        elif reconnect_token:
            session = await container.session_repo.get_by_reconnect_token(reconnect_token)
            if session and session.reconnect_expires_at_monotonic <= container.clock.monotonic():
                session = None

        if session is None:
            await websocket.close(code=4401, reason="Invalid session")
            return

        player_id = str(session.player_id)
        try:
            room = await container.room_use_cases.get_room(room_id, player_id)
        except DomainError:
            await websocket.close(code=4404, reason="Room access denied")
            return

        await websocket.accept()
        conn = container.ws_hub.register(room_id, player_id, websocket)
        await container.ws_hub.send_direct(
            conn,
            event_type="ROOM_STATE",
            room_id=room_id,
            payload={
                "room": container.room_use_cases.serialize_room(room, viewer_player_id=player_id),
                "reconnect_token": session.reconnect_token,
            },
        )
        await container.room_use_cases.set_connection_state(room_id, player_id, True)

        last_client_seq = -1
        limiter = SlidingWindowRateLimiter(max_requests=120, window_seconds=60.0)
        try:
            while True:
                packet = await asyncio.wait_for(websocket.receive(), timeout=60.0)
                if packet["type"] == "websocket.disconnect":
                    break
                raw_text = packet.get("text")
                if not isinstance(raw_text, str):
                    await websocket.close(code=1003, reason="JSON text frames required")
                    break
                if not limiter.allow(player_id):
                    await websocket.close(code=4429, reason="Message rate limit reached")
                    break
                if len(raw_text.encode("utf-8")) > MAX_WS_BYTES:
                    await websocket.close(code=1009, reason="Message exceeds 16 KB")
                    break

                try:
                    envelope = WsEnvelope.model_validate(json.loads(raw_text))
                except (json.JSONDecodeError, ValidationError):
                    await container.ws_hub.send_direct(
                        conn,
                        event_type="ERROR",
                        room_id=room_id,
                        payload={"code": "INVALID_SCHEMA", "message": "Invalid message envelope."},
                    )
                    continue

                if envelope.v != 1:
                    await container.ws_hub.send_direct(
                        conn,
                        event_type="ERROR",
                        room_id=room_id,
                        payload={"code": "UNSUPPORTED_VERSION", "message": "Expected v=1."},
                    )
                    continue

                if envelope.seq <= last_client_seq:
                    continue
                last_client_seq = envelope.seq

                try:
                    if envelope.room_id and envelope.room_id != room_id:
                        raise DomainError(
                            "Message room does not match connection.", code="ROOM_MISMATCH"
                        )
                    await container.room_use_cases.get_room(room_id, player_id)
                    await _dispatch_ws_event(container, conn, room_id, player_id, session, envelope)
                    if websocket.application_state == WebSocketState.DISCONNECTED:
                        break
                except (ValidationError, ValueError, KeyError, TypeError):
                    await container.ws_hub.send_direct(
                        conn,
                        event_type="ERROR",
                        room_id=room_id,
                        payload={"code": "INVALID_SCHEMA", "message": "Invalid event payload."},
                    )
                except DomainError as exc:
                    await container.ws_hub.send_direct(
                        conn,
                        event_type="ERROR",
                        room_id=room_id,
                        payload={
                            "code": exc.code,
                            "message": str(exc),
                            "ref_msg_id": envelope.msg_id,
                        },
                    )
                except Exception as exc:  # noqa: BLE001
                    logger.exception("WebSocket operation failed", exc_info=exc)
                    await container.ws_hub.send_direct(
                        conn,
                        event_type="ERROR",
                        room_id=room_id,
                        payload={
                            "code": "INTERNAL_ERROR",
                            "message": "The operation could not be completed.",
                            "ref_msg_id": envelope.msg_id,
                        },
                    )
        except WebSocketDisconnect:
            pass
        except TimeoutError:
            await websocket.close(code=4408, reason="Heartbeat timeout")
        finally:
            if await container.ws_hub.unregister(room_id, player_id, conn):
                await container.room_use_cases.set_connection_state(room_id, player_id, False)

    return router


async def _dispatch_ws_event(
    container: Any,
    conn: Any,
    room_id: str,
    player_id: str,
    session: Any,
    envelope: WsEnvelope,
) -> None:
    etype = envelope.type
    p = envelope.payload

    if etype == "PING":
        session.reconnect_expires_at_monotonic = container.clock.monotonic() + 3600
        await container.ws_hub.send_direct(
            conn,
            event_type="PONG",
            room_id=room_id,
            payload={
                "client_ts_ms": p.get("client_ts_ms", 0),
                "server_ts_ms": container.clock.epoch_ms(),
            },
        )
    elif etype == "REQUEST_STATE_SYNC":
        room = await container.room_use_cases.get_room(room_id, player_id)
        await container.ws_hub.send_direct(
            conn,
            event_type="ROOM_STATE",
            room_id=room_id,
            payload={
                "room": container.room_use_cases.serialize_room(room, viewer_player_id=player_id),
                "reconnect_token": session.reconnect_token,
            },
        )
    elif etype == "JOIN_ROOM":
        current = await container.room_use_cases.get_room(room_id, player_id)
        if str(p.get("room_code", "")).upper() != str(current.code):
            raise DomainError("Use REST to join a different room.", code="ROOM_MISMATCH")
        room = await container.room_use_cases.join_room(
            JoinRoomCommand(
                room_code=str(p.get("room_code", "")),
                invite_token=str(p.get("invite_token", "")),
                player_id=player_id,
                display_name=str(p.get("display_name", session.display_name)),
            )
        )
        await container.ws_hub.send_direct(
            conn,
            event_type="ROOM_STATE",
            room_id=room_id,
            payload={
                "room": container.room_use_cases.serialize_room(room, viewer_player_id=player_id),
                "reconnect_token": session.reconnect_token,
            },
        )
    elif etype == "LEAVE_ROOM":
        await container.room_use_cases.leave_room(room_id, player_id)
    elif etype == "PLAYER_READY":
        if not isinstance(p.get("ready", True), bool):
            raise ValueError("ready must be boolean")
        await container.room_use_cases.set_player_ready(
            room_id, player_id, bool(p.get("ready", True))
        )
    elif etype == "UPDATE_SETTINGS":
        settings_body = UpdateRoomSettingsRequest.model_validate(p)
        await container.room_use_cases.update_settings(
            room_id, player_id, **settings_body.model_dump(exclude_none=True)
        )
    elif etype == "KICK_PLAYER":
        target = p.get("player_id")
        if not isinstance(target, str):
            raise ValueError("player_id is required")
        await container.room_use_cases.kick_player(room_id, player_id, target)
    elif etype == "CANCEL_MATCH":
        await container.match_use_cases.cancel_match(room_id, player_id)
    elif etype == "START_MATCH":
        await container.match_use_cases.start_match(room_id, player_id)
    elif etype == "SUBMIT_GUESS":
        body = SubmitGuessRequest.model_validate({**p, "round_id": envelope.round_id})
        await container.match_use_cases.submit_guess(
            SubmitGuessCommand(
                room_id=room_id,
                player_id=player_id,
                round_id=body.round_id,
                lat=body.lat,
                lng=body.lng,
                is_final=body.is_final,
            )
        )
    elif etype == "REQUEST_NEXT_ROUND":
        await container.match_use_cases.advance_round(room_id, player_id)
    else:
        await container.ws_hub.send_direct(
            conn,
            event_type="ERROR",
            room_id=room_id,
            payload={"code": "UNKNOWN_EVENT", "message": f"Unsupported WS event: {etype}"},
        )
