"""Player, PlayerSession, and Team domain entities."""

from __future__ import annotations

from dataclasses import dataclass, field

from app.domain.value_objects import PlayerId


@dataclass(slots=True)
class Team:
    id: str
    name: str
    health: int = 6000
    member_ids: list[str] = field(default_factory=list)


@dataclass(slots=True)
class Player:
    id: PlayerId
    display_name: str
    is_host: bool = False
    is_ready: bool = False
    connected: bool = True
    team_id: str | None = None
    health: int = 6000
    eliminated: bool = False
    total_score: int = 0

    def __post_init__(self) -> None:
        cleaned = self.display_name.strip()
        if not cleaned:
            cleaned = "Explorer"
        self.display_name = cleaned[:32]


@dataclass(slots=True)
class PlayerSession:
    session_token: str
    player_id: PlayerId
    display_name: str
    reconnect_token: str
    reconnect_expires_at_monotonic: float
    last_seen_seq: int = 0
