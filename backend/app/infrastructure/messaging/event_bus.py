"""Bounded WebSocket connection hub and event broadcaster."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

from app.application.ports import EventPublisher
from app.domain.events import DomainEvent
from fastapi import WebSocket

logger = logging.getLogger(__name__)


@dataclass(slots=True)
class ClientConnection:
    room_id: str
    player_id: str
    websocket: WebSocket
    queue: asyncio.Queue[str] = field(default_factory=lambda: asyncio.Queue(maxsize=64))
    writer_task: asyncio.Task[None] | None = None
    close_task: asyncio.Task[None] | None = None


class WebSocketHub(EventPublisher):
    """Manages active WebSocket clients per room with bounded outgoing queues."""

    def __init__(self) -> None:
        self._rooms: dict[str, dict[str, ClientConnection]] = {}
        self._seq: dict[str, int] = {}

    def register(self, room_id: str, player_id: str, websocket: WebSocket) -> ClientConnection:
        room_conns = self._rooms.setdefault(room_id, {})
        previous = room_conns.pop(player_id, None)
        if previous is not None and previous.writer_task is not None:
            previous.writer_task.cancel()
            previous.close_task = asyncio.create_task(self._close(previous, 4001))

        conn = ClientConnection(room_id=room_id, player_id=player_id, websocket=websocket)
        conn.writer_task = asyncio.create_task(self._writer_loop(conn))
        room_conns[player_id] = conn
        return conn

    async def unregister(self, room_id: str, player_id: str, conn: ClientConnection) -> bool:
        room_conns = self._rooms.get(room_id)
        was_current = room_conns is not None and room_conns.get(player_id) is conn
        if was_current and room_conns is not None:
            room_conns.pop(player_id, None)
            if not room_conns:
                self._rooms.pop(room_id, None)
                self._seq.pop(room_id, None)
        if conn.writer_task is not None and not conn.writer_task.done():
            conn.writer_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await conn.writer_task
        if conn.close_task is not None:
            await conn.close_task
        return was_current

    async def publish(self, event: DomainEvent, *, target_player_id: str | None = None) -> None:
        room_conns = self._rooms.get(event.room_id)
        if not room_conns:
            return
        seq = self._seq.get(event.room_id, 0) + 1
        self._seq[event.room_id] = seq

        envelope = json.dumps(
            {
                "v": 1,
                "type": event.event_type,
                "msg_id": uuid.uuid4().hex,
                "room_id": event.room_id,
                "round_id": event.round_id,
                "seq": seq,
                "ts_ms": int(time.time() * 1000),
                "payload": event.payload,
            }
        )

        targets = (
            [room_conns[target_player_id]]
            if target_player_id is not None and target_player_id in room_conns
            else ([] if target_player_id is not None else list(room_conns.values()))
        )
        for conn in targets:
            self._enqueue_or_drop(conn, envelope)

    async def send_direct(
        self,
        conn: ClientConnection,
        *,
        event_type: str,
        room_id: str,
        payload: dict[str, Any],
        round_id: str | None = None,
    ) -> None:
        seq = self._seq.get(room_id, 0) + 1
        self._seq[room_id] = seq
        envelope = json.dumps(
            {
                "v": 1,
                "type": event_type,
                "msg_id": uuid.uuid4().hex,
                "room_id": room_id,
                "round_id": round_id,
                "seq": seq,
                "ts_ms": int(time.time() * 1000),
                "payload": payload,
            }
        )
        self._enqueue_or_drop(conn, envelope)

    def _enqueue_or_drop(self, conn: ClientConnection, message: str) -> None:
        if conn.queue.full():
            logger.warning(
                "Disconnecting slow WebSocket client player=%s room=%s",
                conn.player_id,
                conn.room_id,
            )
            if conn.writer_task is not None:
                conn.writer_task.cancel()
            if conn.close_task is None:
                conn.close_task = asyncio.create_task(self._close(conn, 1013))
            return
        conn.queue.put_nowait(message)

    @staticmethod
    async def _close(conn: ClientConnection, code: int) -> None:
        with contextlib.suppress(Exception):
            await conn.websocket.close(code=code)

    async def shutdown(self) -> None:
        for connections in list(self._rooms.values()):
            for conn in list(connections.values()):
                await self._close(conn, 1001)
                await self.unregister(conn.room_id, conn.player_id, conn)

    async def disconnect_player(self, room_id: str, player_id: str) -> None:
        conn = self._rooms.get(room_id, {}).get(player_id)
        if conn:
            await self._close(conn, 4404)
            await self.unregister(room_id, player_id, conn)

    async def release_room(self, room_id: str) -> None:
        for player_id in list(self._rooms.get(room_id, {})):
            await self.disconnect_player(room_id, player_id)
        self._seq.pop(room_id, None)

    @staticmethod
    async def _writer_loop(conn: ClientConnection) -> None:
        try:
            while True:
                msg = await conn.queue.get()
                await asyncio.wait_for(conn.websocket.send_text(msg), timeout=10.0)
        except asyncio.CancelledError:
            return
        except Exception:  # noqa: BLE001
            await WebSocketHub._close(conn, 1013)
