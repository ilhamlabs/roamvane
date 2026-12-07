"""SQLite connection management, WAL configuration, migrations, and backup/restore."""

from __future__ import annotations

import asyncio
import logging
import sqlite3
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path

import aiosqlite

logger = logging.getLogger(__name__)


class DatabaseManager:
    """Manages an aiosqlite database with WAL mode, foreign keys, and SQL migrations."""

    def __init__(self, db_path: Path, migrations_dir: Path) -> None:
        self.db_path = db_path
        self.migrations_dir = migrations_dir
        self._conn: aiosqlite.Connection | None = None
        self._write_lock = asyncio.Lock()

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[aiosqlite.Connection]:
        async with self._write_lock:
            conn = self.connection
            await conn.execute("BEGIN IMMEDIATE")
            try:
                yield conn
                await conn.commit()
            except BaseException:
                await conn.rollback()
                raise

    async def initialize(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = await aiosqlite.connect(self.db_path)
        self._conn.row_factory = aiosqlite.Row
        await self._conn.execute("PRAGMA foreign_keys = ON;")
        await self._conn.execute("PRAGMA busy_timeout = 5000;")
        try:
            await self._conn.execute("PRAGMA journal_mode = WAL;")
            await self._conn.execute("PRAGMA synchronous = NORMAL;")
        except sqlite3.Error as exc:
            logger.warning(
                "WAL mode unavailable on this filesystem, continuing with default: %s", exc
            )
        await self._run_migrations()

    @property
    def connection(self) -> aiosqlite.Connection:
        if self._conn is None:
            raise RuntimeError("DatabaseManager is not initialized.")
        return self._conn

    async def close(self) -> None:
        if self._conn is not None:
            await self._conn.close()
            self._conn = None

    async def _run_migrations(self) -> None:
        conn = self.connection
        await conn.execute(
            """
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                applied_at TEXT NOT NULL
            );
            """
        )
        await conn.commit()

        async with conn.execute("SELECT version FROM schema_migrations") as cursor:
            rows = await cursor.fetchall()
        applied = {int(row["version"]) for row in rows}

        migration_files = sorted(self.migrations_dir.glob("*.sql"))
        known = {int(p.name.split("_", 1)[0]) for p in migration_files}
        if applied - known:
            raise RuntimeError("Database schema is newer than this Roamvane installation.")
        for sql_file in migration_files:
            prefix = sql_file.name.split("_", 1)[0]
            version = int(prefix)
            if version in applied:
                continue
            script = sql_file.read_text(encoding="utf-8")
            try:
                await conn.executescript("BEGIN IMMEDIATE;\n" + script)
                await conn.execute(
                    "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
                    (version, sql_file.name, datetime.now(UTC).isoformat()),
                )
                await conn.commit()
            except BaseException:
                await conn.rollback()
                raise
            logger.info("Applied migration %s", sql_file.name)

    async def create_backup_file(self, dest_path: Path) -> Path:
        """Creates a consistent SQLite backup snapshot using sqlite3.backup."""
        dest_path.parent.mkdir(parents=True, exist_ok=True)
        async with self._write_lock, aiosqlite.connect(dest_path) as dst:
            await self.connection.backup(dst)
        return dest_path

    async def restore_from_file(self, backup_path: Path) -> None:
        """Validates and restores a SQLite backup file atomically."""
        async with self._write_lock, aiosqlite.connect(backup_path) as source:
            async with source.execute("PRAGMA integrity_check") as cur:
                if await cur.fetchone() != ("ok",):
                    raise ValueError("Backup failed SQLite integrity validation.")
            try:
                async with source.execute("SELECT version FROM schema_migrations") as cur:
                    versions = {int(row[0]) for row in await cur.fetchall()}
                known = {int(p.name.split("_", 1)[0]) for p in self.migrations_dir.glob("*.sql")}
                if versions != known:
                    raise ValueError("Backup schema version does not match this installation.")
                async with source.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ) as cur:
                    tables = {str(row[0]) for row in await cur.fetchall()}
                if not {"players", "matches", "application_settings", "api_usage_daily"} <= tables:
                    raise ValueError("Backup is not a Roamvane database.")
            except sqlite3.Error as exc:
                raise ValueError("Backup is not a Roamvane database.") from exc
            await source.backup(self.connection)
