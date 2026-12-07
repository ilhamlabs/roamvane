"""Application layer outbound ports (Protocols) and shared DTOs."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Protocol

from app.domain.entities import MatchResult, PlayerSession, Room
from app.domain.events import DomainEvent
from app.domain.value_objects import Coordinates


@dataclass(frozen=True, slots=True)
class LocationCandidate:
    lat: float
    lng: float
    country_code: str
    region: str
    urban_tier: str
    label: str = ""

    def to_coordinates(self) -> Coordinates:
        return Coordinates(lat=self.lat, lng=self.lng)

    @property
    def key(self) -> str:
        return f"{self.lat:.4f},{self.lng:.4f}"


@dataclass(frozen=True, slots=True)
class MapDescriptor:
    id: str
    name: str
    description: str
    category: str
    default_scale_km: float
    candidate_count: int
    is_custom: bool = False
    source_attribution: str = ""


@dataclass(frozen=True, slots=True)
class AppConfiguration:
    maps_api_key: str | None = None
    demo_mode: bool = False
    network_mode: str = "single_player"  # single_player | lan | tunnl_gg
    lan_enabled: bool = False
    public_port: int = 3000
    admin_port: int = 3001
    street_view_monthly_cap: int = 5000
    dynamic_maps_monthly_cap: int = 10000
    warning_threshold_pct: int = 80
    cutoff_threshold_pct: int = 90
    retention_days: int = 365
    setup_completed: bool = False
    tunnel_prefer_stable: bool = False


@dataclass(frozen=True, slots=True)
class TunnelStatusInfo:
    state: str  # STOPPED | STARTING | RUNNING | RECONNECTING | ERROR
    public_url: str | None = None
    subdomain: str | None = None
    stable: bool = False
    idle_timeout_seconds: int | None = None
    max_lifetime_seconds: int | None = None
    error_message: str | None = None


@dataclass(frozen=True, slots=True)
class UsageSnapshot:
    usage_month: str
    session_maps_loads: int
    session_street_view_loads: int
    daily_maps_loads: int
    daily_street_view_loads: int
    monthly_maps_loads: int
    monthly_street_view_loads: int
    maps_monthly_cap: int
    street_view_monthly_cap: int
    warning_threshold_pct: int
    cutoff_threshold_pct: int
    estimated_cost_usd: float


class Clock(Protocol):
    def monotonic(self) -> float: ...
    def epoch_ms(self) -> int: ...
    def today_iso(self) -> str: ...
    def month_iso(self) -> str: ...


class RandomNumberGenerator(Protocol):
    def choice(self, seq: Sequence[Any], *, seed_rng: Any | None = None) -> Any: ...
    def token_hex(self, nbytes: int = 16) -> str: ...
    def room_code(self) -> str: ...


class RoomRepository(Protocol):
    async def save(self, room: Room) -> None: ...
    async def get_by_id(self, room_id: str) -> Room | None: ...
    async def get_by_code(self, code: str) -> Room | None: ...
    async def delete(self, room_id: str) -> None: ...
    async def list_all(self) -> list[Room]: ...
    async def count(self) -> int: ...


class SessionRepository(Protocol):
    async def save_session(self, session: PlayerSession) -> None: ...
    async def get_by_token(self, session_token: str) -> PlayerSession | None: ...
    async def get_by_reconnect_token(self, reconnect_token: str) -> PlayerSession | None: ...


class MatchRepository(Protocol):
    async def save_match_result(
        self,
        *,
        result: MatchResult,
        is_multiplayer: bool,
        started_at_iso: str,
        finished_at_iso: str,
        round_rows: list[dict[str, Any]],
    ) -> None: ...
    async def get_match_result(self, match_id: str) -> dict[str, Any] | None: ...
    async def list_recent_matches(
        self, player_id: str, limit: int = 25
    ) -> list[dict[str, Any]]: ...


class StatisticsRepository(Protocol):
    async def get_player_profile(self, player_id: str) -> dict[str, Any]: ...
    async def update_player_profile(
        self,
        player_id: str,
        *,
        display_name: str,
        preferred_theme: str,
        preferred_map_id: str,
        preferred_movement: str,
        avatar_color: str,
    ) -> dict[str, Any]: ...
    async def get_player_statistics(self, player_id: str) -> dict[str, Any]: ...
    async def record_usage_reservation(
        self, *, usage_date: str, sku: str, delta: int = 1
    ) -> int: ...
    async def get_usage_totals(self, *, usage_date: str, usage_month: str) -> dict[str, int]: ...
    async def export_all(self) -> dict[str, Any]: ...
    async def delete_all_player_data(self) -> None: ...
    async def prune_history(self, retention_days: int) -> None: ...


class ConfigurationRepository(Protocol):
    async def load(self) -> AppConfiguration: ...
    async def save(self, config: AppConfiguration) -> None: ...


class LocationCandidateProvider(Protocol):
    async def list_maps(self) -> list[MapDescriptor]: ...
    async def get_map(self, map_id: str) -> MapDescriptor | None: ...
    async def sample_candidate(
        self,
        map_id: str,
        *,
        exclude_keys: set[str],
        seed: int | None = None,
        round_index: int = 0,
    ) -> LocationCandidate: ...
    async def import_custom_map(
        self,
        *,
        map_id: str,
        name: str,
        description: str,
        default_scale_km: float,
        source_attribution: str,
        coordinates: list[LocationCandidate],
    ) -> MapDescriptor: ...


class TunnelProvider(Protocol):
    async def start_tunnel(self, *, local_port: int, prefer_stable: bool) -> TunnelStatusInfo: ...
    async def stop_tunnel(self) -> TunnelStatusInfo: ...
    async def get_status(self) -> TunnelStatusInfo: ...
    async def health_check(self) -> bool: ...


class EventPublisher(Protocol):
    async def publish(self, event: DomainEvent, *, target_player_id: str | None = None) -> None: ...
