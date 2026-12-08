"""Application DTOs."""

from __future__ import annotations

from dataclasses import dataclass

from app.domain.value_objects import GameMode, MovementMode, TeamScoringRule


@dataclass(frozen=True, slots=True)
class CreateRoomCommand:
    host_player_id: str
    host_display_name: str
    mode: GameMode
    map_id: str
    round_count: int = 5
    round_duration_sec: int = 120
    movement_mode: MovementMode = MovementMode.MOVING
    max_players: int = 20
    auto_advance: bool = False
    is_multiplayer: bool = True
    seed: int | None = None
    team_scoring_rule: TeamScoringRule = TeamScoringRule.BEST_PLAYER


@dataclass(frozen=True, slots=True)
class JoinRoomCommand:
    room_code: str
    invite_token: str
    player_id: str
    display_name: str
    team_id: str | None = None


@dataclass(frozen=True, slots=True)
class PrepareRoundCommand:
    room_id: str
    player_id: str
    round_id: str
    pano_id: str
    actual_lat: float
    actual_lng: float
    heading: float = 0.0
    pitch: float = 0.0


@dataclass(frozen=True, slots=True)
class SubmitGuessCommand:
    room_id: str
    player_id: str
    round_id: str
    lat: float
    lng: float
    is_final: bool = True
