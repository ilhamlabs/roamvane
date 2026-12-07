"""Bounded in-memory repositories for active rooms and player sessions."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Awaitable, Callable

from app.application.ports import Clock, RoomRepository, SessionRepository
from app.domain.entities import PlayerSession, Room

logger = logging.getLogger(__name__)


class InMemoryRoomRepository(RoomRepository):
    def __init__(self, *, clock: Clock, room_ttl_seconds: float = 7200.0) -> None:
        self._rooms: dict[str, Room] = {}
        self._code_index: dict[str, str] = {}
        self._clock = clock
        self._ttl = room_ttl_seconds
        self._reaper_task: asyncio.Task[None] | None = None
        self.on_delete: Callable[[str], Awaitable[None]] | None = None

    async def save(self, room: Room) -> None:
        room.revision += 1
        self._rooms[room.id] = room
        self._code_index[str(room.code)] = room.id

    async def get_by_id(self, room_id: str) -> Room | None:
        return self._rooms.get(room_id)

    async def get_by_code(self, code: str) -> Room | None:
        room_id = self._code_index.get(code.strip().upper())
        if room_id is None:
            return None
        return self._rooms.get(room_id)

    async def delete(self, room_id: str) -> None:
        room = self._rooms.pop(room_id, None)
        if room is not None:
            self._code_index.pop(str(room.code), None)
            if self.on_delete is not None:
                await self.on_delete(room_id)

    async def list_all(self) -> list[Room]:
        return list(self._rooms.values())

    async def count(self) -> int:
        return len(self._rooms)

    async def prune_expired(self) -> int:
        now = self._clock.monotonic()
        expired = [
            rid
            for rid, room in self._rooms.items()
            if (now - room.last_activity_monotonic) > self._ttl
        ]
        for rid in expired:
            await self.delete(rid)
        if expired:
            logger.info("Reaped %d expired inactive rooms", len(expired))
        return len(expired)

    def start_reaper(self, interval_seconds: float = 300.0) -> None:
        if self._reaper_task is not None and not self._reaper_task.done():
            return

        async def _loop() -> None:
            try:
                while True:
                    await asyncio.sleep(interval_seconds)
                    await self.prune_expired()
            except asyncio.CancelledError:
                return

        self._reaper_task = asyncio.create_task(_loop())

    async def stop_reaper(self) -> None:
        if self._reaper_task is not None and not self._reaper_task.done():
            self._reaper_task.cancel()
            await self._reaper_task
            self._reaper_task = None


class InMemorySessionRepository(SessionRepository):
    def __init__(self, *, max_sessions: int = 2000) -> None:
        self._by_token: dict[str, PlayerSession] = {}
        self._by_reconnect: dict[str, str] = {}
        self._max_sessions = max_sessions

    def clear(self) -> None:
        self._by_token.clear()
        self._by_reconnect.clear()

    async def save_session(self, session: PlayerSession) -> None:
        previous = self._by_token.get(session.session_token)
        if previous is not None:
            self._by_reconnect.pop(previous.reconnect_token, None)
        if previous is None and len(self._by_token) >= self._max_sessions:
            oldest = next(iter(self._by_token))
            removed = self._by_token.pop(oldest)
            self._by_reconnect.pop(removed.reconnect_token, None)
        self._by_token[session.session_token] = session
        self._by_reconnect[session.reconnect_token] = session.session_token

    async def get_by_token(self, session_token: str) -> PlayerSession | None:
        session = self._by_token.get(session_token)
        if session is not None:
            session.reconnect_expires_at_monotonic = time.monotonic() + 3600
        return session

    async def get_by_reconnect_token(self, reconnect_token: str) -> PlayerSession | None:
        session_token = self._by_reconnect.get(reconnect_token)
        if session_token is None:
            return None
        session = self._by_token.get(session_token)
        if session and session.reconnect_expires_at_monotonic <= time.monotonic():
            return None
        return session
