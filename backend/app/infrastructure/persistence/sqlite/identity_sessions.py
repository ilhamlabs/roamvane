"""Durable local player identity with bounded, transient reconnect sessions."""

import hashlib
import secrets
import time

from app.domain.entities import PlayerSession
from app.domain.value_objects import PlayerId
from app.infrastructure.persistence.memory.room_repo import InMemorySessionRepository
from app.infrastructure.persistence.sqlite.database import DatabaseManager

IDENTITY_LIFETIME_SEC = 30 * 24 * 3600


class SqliteIdentitySessions(InMemorySessionRepository):
    def __init__(self, db: DatabaseManager) -> None:
        super().__init__()
        self._db = db

    async def save_session(self, session: PlayerSession) -> None:
        await super().save_session(session)
        digest = hashlib.sha256(session.session_token.encode()).hexdigest()
        async with self._db.transaction() as conn:
            await conn.execute(
                "DELETE FROM player_credentials WHERE expires_at < ?", (time.time(),)
            )
            await conn.execute(
                "INSERT OR REPLACE INTO player_credentials VALUES (?, ?, ?, ?)",
                (
                    digest,
                    str(session.player_id),
                    session.display_name,
                    time.time() + IDENTITY_LIFETIME_SEC,
                ),
            )

    async def get_by_token(self, session_token: str) -> PlayerSession | None:
        cached = await super().get_by_token(session_token)
        if cached is not None:
            return cached
        digest = hashlib.sha256(session_token.encode()).hexdigest()
        async with self._db.connection.execute(
            "SELECT player_id, display_name FROM player_credentials "
            "WHERE credential_hash = ? AND expires_at > ?",
            (digest, time.time()),
        ) as cur:
            row = await cur.fetchone()
        if row is None:
            return None
        session = PlayerSession(
            session_token=session_token,
            player_id=PlayerId(str(row["player_id"])),
            display_name=str(row["display_name"]),
            reconnect_token=secrets.token_hex(24),
            reconnect_expires_at_monotonic=time.monotonic() + 3600,
        )
        await self.save_session(session)
        return session
