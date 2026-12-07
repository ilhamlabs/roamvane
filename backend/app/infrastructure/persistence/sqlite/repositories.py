"""SQLite parameterized repositories for matches, statistics, config, and custom maps."""

from __future__ import annotations

import json
from dataclasses import asdict
from datetime import UTC, datetime, timedelta
from typing import Any

from app.application.ports import (
    AppConfiguration,
    ConfigurationRepository,
    LocationCandidate,
    MapDescriptor,
    MatchRepository,
    StatisticsRepository,
)
from app.domain.entities import MatchResult
from app.infrastructure.persistence.sqlite.database import DatabaseManager

_CONFIG_KEY = "roamvane_app_config"


class SqliteConfigurationRepository(ConfigurationRepository):
    def __init__(self, db: DatabaseManager, *, demo_mode_default: bool = False) -> None:
        self._db = db
        self._demo_mode_default = demo_mode_default
        self._cached: AppConfiguration | None = None

    async def load(self) -> AppConfiguration:
        if self._cached is not None:
            return self._cached
        conn = self._db.connection
        async with conn.execute(
            "SELECT value_json FROM application_settings WHERE key = ?", (_CONFIG_KEY,)
        ) as cur:
            row = await cur.fetchone()
        if row is None:
            cfg = AppConfiguration(demo_mode=self._demo_mode_default)
            self._cached = cfg
            return cfg
        data = json.loads(str(row["value_json"]))
        cfg = AppConfiguration(
            maps_api_key=data.get("maps_api_key"),
            demo_mode=bool(data.get("demo_mode", self._demo_mode_default)),
            network_mode=str(data.get("network_mode", "single_player")),
            lan_enabled=bool(data.get("lan_enabled", False)),
            public_port=int(data.get("public_port", 3000)),
            admin_port=int(data.get("admin_port", 3001)),
            street_view_monthly_cap=int(data.get("street_view_monthly_cap", 5000)),
            dynamic_maps_monthly_cap=int(data.get("dynamic_maps_monthly_cap", 10000)),
            warning_threshold_pct=int(data.get("warning_threshold_pct", 80)),
            cutoff_threshold_pct=int(data.get("cutoff_threshold_pct", 90)),
            retention_days=int(data.get("retention_days", 365)),
            setup_completed=bool(data.get("setup_completed", False)),
            tunnel_prefer_stable=bool(data.get("tunnel_prefer_stable", False)),
        )
        self._cached = cfg
        return cfg

    async def save(self, config: AppConfiguration) -> None:
        async with self._db.transaction():
            conn = self._db.connection
            now_iso = datetime.now(UTC).isoformat()
            payload = json.dumps(asdict(config))
            await conn.execute(
                """
                INSERT INTO application_settings (key, value_json, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET
                    value_json = excluded.value_json,
                    updated_at = excluded.updated_at
                """,
                (_CONFIG_KEY, payload, now_iso),
            )
            self._cached = config

    def invalidate_cache(self) -> None:
        self._cached = None


class SqliteMatchRepository(MatchRepository):
    def __init__(self, db: DatabaseManager) -> None:
        self._db = db

    async def save_match_result(
        self,
        *,
        result: MatchResult,
        is_multiplayer: bool,
        started_at_iso: str,
        finished_at_iso: str,
        round_rows: list[dict[str, Any]],
    ) -> None:
        async with self._db.transaction():
            conn = self._db.connection
            await conn.execute(
                """
                INSERT OR REPLACE INTO matches (
                    id, mode, map_id, movement_mode, round_count,
                    is_multiplayer, started_at, finished_at, winner_player_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(result.match_id),
                    result.mode.value,
                    result.map_id,
                    result.movement_mode.value,
                    result.rounds_played,
                    1 if is_multiplayer else 0,
                    started_at_iso,
                    finished_at_iso,
                    result.winner_player_id,
                ),
            )

            for standing in result.standings:
                await conn.execute(
                    """
                    INSERT OR IGNORE INTO players (id, display_name, created_at, updated_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (standing.player_id, standing.display_name, finished_at_iso, finished_at_iso),
                )
                await conn.execute(
                    """
                    INSERT OR REPLACE INTO match_participants (
                        match_id, player_id, display_name, total_score, final_rank, is_winner
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        str(result.match_id),
                        standing.player_id,
                        standing.display_name,
                        standing.total_score,
                        standing.rank,
                        1 if standing.player_id == result.winner_player_id else 0,
                    ),
                )

            for row in round_rows:
                await conn.execute(
                    """
                    INSERT OR REPLACE INTO round_statistics (
                        id, match_id, round_index, player_id, distance_meters, score, guess_time_ms
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        row["id"],
                        row["match_id"],
                        row["round_index"],
                        row["player_id"],
                        row["distance_meters"],
                        row["score"],
                        row["guess_time_ms"],
                    ),
                )

            # Update aggregate player_statistics for participants
            for standing in result.standings:
                pid = standing.player_id
                p_rounds = [r for r in round_rows if r["player_id"] == pid]
                best_rnd = max((int(r["score"]) for r in p_rounds), default=0)
                dists = [
                    float(r["distance_meters"])
                    for r in p_rounds
                    if r["distance_meters"] is not None
                ]
                async with conn.execute(
                    "SELECT * FROM player_statistics WHERE player_id = ?", (pid,)
                ) as cur:
                    prev = await cur.fetchone()
                if prev is None:
                    avg_d = sum(dists) / len(dists) if dists else 0.0
                    await conn.execute(
                        """
                        INSERT INTO player_statistics (
                            player_id, matches_played, matches_won, total_rounds,
                            best_match_score, best_round_score, average_distance_meters, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            pid,
                            1,
                            1 if pid == result.winner_player_id else 0,
                            len(p_rounds),
                            standing.total_score,
                            best_rnd,
                            avg_d,
                            finished_at_iso,
                        ),
                    )
                else:
                    prev_rounds = int(prev["total_rounds"])
                    new_rounds = prev_rounds + len(p_rounds)
                    total_dist_sum = float(prev["average_distance_meters"]) * prev_rounds + sum(
                        dists
                    )
                    new_avg = total_dist_sum / new_rounds if new_rounds > 0 else 0.0
                    await conn.execute(
                        """
                        UPDATE player_statistics SET
                            matches_played = matches_played + 1,
                            matches_won = matches_won + ?,
                            total_rounds = ?,
                            best_match_score = MAX(best_match_score, ?),
                            best_round_score = MAX(best_round_score, ?),
                            average_distance_meters = ?,
                            updated_at = ?
                        WHERE player_id = ?
                        """,
                        (
                            1 if pid == result.winner_player_id else 0,
                            new_rounds,
                            standing.total_score,
                            best_rnd,
                            new_avg,
                            finished_at_iso,
                            pid,
                        ),
                    )

    async def get_match_result(self, match_id: str) -> dict[str, Any] | None:
        conn = self._db.connection
        async with conn.execute("SELECT * FROM matches WHERE id = ?", (match_id,)) as cur:
            match_row = await cur.fetchone()
        if match_row is None:
            return None
        async with conn.execute(
            "SELECT * FROM match_participants WHERE match_id = ? ORDER BY final_rank ASC",
            (match_id,),
        ) as cur:
            participants = [dict(r) for r in await cur.fetchall()]
        async with conn.execute(
            "SELECT * FROM round_statistics WHERE match_id = ? ORDER BY round_index ASC",
            (match_id,),
        ) as cur:
            rounds = [dict(r) for r in await cur.fetchall()]
        return {
            "match": dict(match_row),
            "participants": participants,
            "rounds": rounds,
        }

    async def list_recent_matches(self, player_id: str, limit: int = 25) -> list[dict[str, Any]]:
        conn = self._db.connection
        async with conn.execute(
            """
            SELECT m.id, m.mode, m.map_id, m.movement_mode, m.round_count,
                   m.is_multiplayer, m.started_at, m.finished_at, m.winner_player_id,
                   mp.total_score, mp.final_rank, mp.is_winner
            FROM matches m
            JOIN match_participants mp ON mp.match_id = m.id
            WHERE mp.player_id = ?
            ORDER BY m.finished_at DESC
            LIMIT ?
            """,
            (player_id, limit),
        ) as cur:
            return [dict(r) for r in await cur.fetchall()]


class SqliteStatisticsRepository(StatisticsRepository):
    def __init__(self, db: DatabaseManager) -> None:
        self._db = db

    async def prune_history(self, retention_days: int) -> None:
        cutoff = (datetime.now(UTC) - timedelta(days=retention_days)).isoformat()
        async with self._db.transaction() as conn:
            await conn.execute("DELETE FROM matches WHERE finished_at < ?", (cutoff,))

    async def get_player_profile(self, player_id: str) -> dict[str, Any]:
        conn = self._db.connection
        async with conn.execute(
            """
            SELECT p.id, p.display_name, pp.preferred_theme, pp.preferred_map_id,
                   pp.preferred_movement, pp.avatar_color
            FROM players p
            LEFT JOIN player_profiles pp ON pp.player_id = p.id
            WHERE p.id = ?
            """,
            (player_id,),
        ) as cur:
            row = await cur.fetchone()
        if row is None:
            return {
                "player_id": player_id,
                "display_name": "Explorer",
                "preferred_theme": "dark",
                "preferred_map_id": "world",
                "preferred_movement": "MOVING",
                "avatar_color": "#10b981",
            }
        return {
            "player_id": row["id"],
            "display_name": row["display_name"],
            "preferred_theme": row["preferred_theme"] or "dark",
            "preferred_map_id": row["preferred_map_id"] or "world",
            "preferred_movement": row["preferred_movement"] or "MOVING",
            "avatar_color": row["avatar_color"] or "#10b981",
        }

    async def update_player_profile(
        self,
        player_id: str,
        *,
        display_name: str,
        preferred_theme: str,
        preferred_map_id: str,
        preferred_movement: str,
        avatar_color: str,
    ) -> dict[str, Any]:
        async with self._db.transaction():
            conn = self._db.connection
            now_iso = datetime.now(UTC).isoformat()
            await conn.execute(
                """
                INSERT INTO players (id, display_name, created_at, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    display_name = excluded.display_name,
                    updated_at = excluded.updated_at
                """,
                (player_id, display_name, now_iso, now_iso),
            )
            await conn.execute(
                """
                INSERT INTO player_profiles (
                    player_id, preferred_theme, preferred_map_id, preferred_movement, avatar_color
                ) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(player_id) DO UPDATE SET
                    preferred_theme = excluded.preferred_theme,
                    preferred_map_id = excluded.preferred_map_id,
                    preferred_movement = excluded.preferred_movement,
                    avatar_color = excluded.avatar_color
                """,
                (player_id, preferred_theme, preferred_map_id, preferred_movement, avatar_color),
            )
            return await self.get_player_profile(player_id)

    async def get_player_statistics(self, player_id: str) -> dict[str, Any]:
        conn = self._db.connection
        async with conn.execute(
            "SELECT * FROM player_statistics WHERE player_id = ?", (player_id,)
        ) as cur:
            row = await cur.fetchone()
        if row is None:
            return {
                "player_id": player_id,
                "matches_played": 0,
                "matches_won": 0,
                "total_rounds": 0,
                "best_match_score": 0,
                "best_round_score": 0,
                "average_distance_meters": 0.0,
            }
        return dict(row)

    async def record_usage_reservation(self, *, usage_date: str, sku: str, delta: int = 1) -> int:
        async with self._db.transaction():
            conn = self._db.connection
            await conn.execute(
                """
                INSERT INTO api_usage_daily (usage_date, sku, load_count)
                VALUES (?, ?, ?)
                ON CONFLICT(usage_date, sku) DO UPDATE SET
                    load_count = load_count + excluded.load_count
                """,
                (usage_date, sku, delta),
            )
            async with conn.execute(
                "SELECT load_count FROM api_usage_daily WHERE usage_date = ? AND sku = ?",
                (usage_date, sku),
            ) as cur:
                row = await cur.fetchone()
            return int(row["load_count"]) if row is not None else delta

    async def get_usage_totals(self, *, usage_date: str, usage_month: str) -> dict[str, int]:
        conn = self._db.connection
        totals = {
            "daily_dynamic_maps": 0,
            "daily_dynamic_street_view": 0,
            "monthly_dynamic_maps": 0,
            "monthly_dynamic_street_view": 0,
        }
        async with conn.execute(
            "SELECT sku, load_count FROM api_usage_daily WHERE usage_date = ?", (usage_date,)
        ) as cur:
            for row in await cur.fetchall():
                totals[f"daily_{row['sku']}"] = int(row["load_count"])

        async with conn.execute(
            """
            SELECT sku, COALESCE(SUM(load_count), 0) AS total
            FROM api_usage_daily
            WHERE usage_date LIKE ?
            GROUP BY sku
            """,
            (f"{usage_month}%",),
        ) as cur:
            for row in await cur.fetchall():
                totals[f"monthly_{row['sku']}"] = int(row["total"])
        return totals

    async def export_all(self) -> dict[str, Any]:
        conn = self._db.connection
        result: dict[str, Any] = {}
        for table in (
            "players",
            "player_profiles",
            "matches",
            "match_participants",
            "round_statistics",
            "player_statistics",
            "api_usage_daily",
            "custom_maps",
            "custom_map_coordinates",
        ):
            async with conn.execute(f"SELECT * FROM {table}") as cur:  # noqa: S608
                result[table] = [dict(r) for r in await cur.fetchall()]
        return result

    async def delete_all_player_data(self) -> None:
        async with self._db.transaction():
            conn = self._db.connection
            for table in (
                "round_statistics",
                "match_participants",
                "matches",
                "player_statistics",
                "player_profiles",
                "players",
                "api_usage_daily",
                "player_credentials",
                "custom_map_coordinates",
                "custom_maps",
            ):
                await conn.execute(f"DELETE FROM {table}")  # noqa: S608


class SqliteCustomMapStore:
    """Stores independently sourced custom user coordinate maps."""

    def __init__(self, db: DatabaseManager) -> None:
        self._db = db

    async def list_custom_maps(self) -> list[MapDescriptor]:
        conn = self._db.connection
        async with conn.execute(
            """
            SELECT cm.id, cm.name, cm.description, cm.default_scale_km,
                   cm.source_attribution, COUNT(cmc.id) AS cnt
            FROM custom_maps cm
            LEFT JOIN custom_map_coordinates cmc ON cmc.map_id = cm.id
            GROUP BY cm.id
            ORDER BY cm.created_at DESC
            """
        ) as cur:
            rows = await cur.fetchall()
        return [
            MapDescriptor(
                id=str(r["id"]),
                name=str(r["name"]),
                description=str(r["description"]),
                category="Custom",
                default_scale_km=float(r["default_scale_km"]),
                candidate_count=int(r["cnt"]),
                is_custom=True,
                source_attribution=str(r["source_attribution"]),
            )
            for r in rows
        ]

    async def get_custom_map_coordinates(self, map_id: str) -> list[LocationCandidate]:
        conn = self._db.connection
        async with conn.execute(
            "SELECT lat, lng, country_code, label FROM custom_map_coordinates WHERE map_id = ?",
            (map_id,),
        ) as cur:
            rows = await cur.fetchall()
        return [
            LocationCandidate(
                lat=float(r["lat"]),
                lng=float(r["lng"]),
                country_code=str(r["country_code"]),
                region="custom",
                urban_tier="mixed",
                label=str(r["label"]),
            )
            for r in rows
        ]

    async def save_custom_map(
        self,
        *,
        map_id: str,
        name: str,
        description: str,
        default_scale_km: float,
        source_attribution: str,
        coordinates: list[LocationCandidate],
    ) -> MapDescriptor:
        async with self._db.transaction():
            conn = self._db.connection
            now_iso = datetime.now(UTC).isoformat()
            await conn.execute(
                """
                INSERT OR REPLACE INTO custom_maps (
                    id, name, description, default_scale_km, source_attribution, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (map_id, name, description, default_scale_km, source_attribution, now_iso),
            )
            await conn.execute("DELETE FROM custom_map_coordinates WHERE map_id = ?", (map_id,))
            await conn.executemany(
                """
                INSERT INTO custom_map_coordinates (map_id, lat, lng, country_code, label)
                VALUES (?, ?, ?, ?, ?)
                """,
                [(map_id, c.lat, c.lng, c.country_code, c.label) for c in coordinates],
            )
            return MapDescriptor(
                id=map_id,
                name=name,
                description=description,
                category="Custom",
                default_scale_km=default_scale_km,
                candidate_count=len(coordinates),
                is_custom=True,
                source_attribution=source_attribution,
            )
