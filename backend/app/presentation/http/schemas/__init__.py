"""Pydantic schemas for public and administration REST APIs."""

from __future__ import annotations

from app.domain.value_objects import GameMode, MovementMode, TeamScoringRule
from pydantic import BaseModel, Field


class CreateSessionRequest(BaseModel):
    display_name: str = Field(default="Explorer", min_length=1, max_length=32)


class CreateRoomRequest(BaseModel):
    mode: GameMode = GameMode.CLASSIC
    map_id: str = Field(default="world", min_length=1, max_length=64)
    round_count: int = Field(default=5, ge=1, le=50)
    round_duration_sec: int = Field(default=120, ge=0, le=600)
    movement_mode: MovementMode = MovementMode.MOVING
    max_players: int = Field(default=20, ge=1, le=50)
    auto_advance: bool = False
    is_multiplayer: bool = False
    seed: int | None = None
    team_scoring_rule: TeamScoringRule = TeamScoringRule.BEST_PLAYER


class JoinRoomRequest(BaseModel):
    invite_token: str = Field(min_length=8, max_length=128)
    display_name: str = Field(default="Explorer", min_length=1, max_length=32)
    team_id: str | None = Field(default=None, max_length=16)


class UpdateRoomSettingsRequest(BaseModel):
    mode: GameMode | None = None
    map_id: str | None = Field(default=None, min_length=1, max_length=64)
    round_count: int | None = Field(default=None, ge=1, le=50)
    round_duration_sec: int | None = Field(default=None, ge=0, le=600)
    movement_mode: MovementMode | None = None
    auto_advance: bool | None = Field(default=None, strict=True)


class PrepareRoundRequest(BaseModel):
    round_id: str = Field(min_length=1, max_length=64)
    pano_id: str = Field(min_length=1, max_length=128)
    actual_lat: float = Field(ge=-90.0, le=90.0)
    actual_lng: float = Field(ge=-180.0, le=180.0)
    heading: float = Field(default=0.0, allow_inf_nan=False)
    pitch: float = Field(default=0.0, ge=-90.0, le=90.0)


class SubmitGuessRequest(BaseModel):
    round_id: str = Field(min_length=1, max_length=64)
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)
    is_final: bool = Field(default=True, strict=True)


class ReserveUsageRequest(BaseModel):
    sku: str = Field(pattern="^(dynamic_maps|dynamic_street_view)$")
    count: int = Field(default=1, ge=1, le=10)


class UpdateProfileRequest(BaseModel):
    display_name: str = Field(min_length=1, max_length=32)
    preferred_theme: str = Field(default="dark", pattern="^(dark|light)$")
    preferred_map_id: str = Field(default="world", min_length=1, max_length=64)
    preferred_movement: MovementMode = MovementMode.MOVING
    avatar_color: str = Field(default="#10b981", pattern="^#[0-9a-fA-F]{6}$")


class CustomCoordinateItem(BaseModel):
    lat: float = Field(ge=-90.0, le=90.0)
    lng: float = Field(ge=-180.0, le=180.0)
    country_code: str = Field(default="CUSTOM", max_length=8)
    label: str = Field(default="", max_length=64)


class ImportCustomMapRequest(BaseModel):
    map_id: str = Field(min_length=2, max_length=49)
    name: str = Field(min_length=1, max_length=64)
    description: str = Field(default="", max_length=240)
    default_scale_km: float = Field(default=500.0, ge=1.0, le=5000.0)
    source_attribution: str = Field(default="User-supplied dataset", max_length=160)
    coordinates: list[CustomCoordinateItem] = Field(min_length=1, max_length=5000)


class AdminAuthSessionRequest(BaseModel):
    admin_token: str = Field(min_length=16, max_length=256)


class AdminMapsConfigRequest(BaseModel):
    maps_api_key: str | None = Field(default=None, max_length=128)
    clear_key: bool = False
    demo_mode: bool | None = None
    street_view_monthly_cap: int | None = Field(default=None, ge=100, le=10_000_000)
    dynamic_maps_monthly_cap: int | None = Field(default=None, ge=100, le=10_000_000)
    warning_threshold_pct: int | None = Field(default=None, ge=10, le=99)
    cutoff_threshold_pct: int | None = Field(default=None, ge=10, le=100)
    setup_completed: bool | None = None
    retention_days: int | None = Field(default=None, ge=1, le=3650)


class AdminValidateKeyRequest(BaseModel):
    maps_api_key: str = Field(min_length=1, max_length=128)


class AdminNetworkConfigRequest(BaseModel):
    network_mode: str = Field(pattern="^(single_player|lan|tunnl_gg)$")
    lan_enabled: bool
    tunnel_prefer_stable: bool = False


class AdminStartTunnelRequest(BaseModel):
    host_approved: bool
    prefer_stable: bool | None = None
