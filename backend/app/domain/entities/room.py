"""Room aggregate entity enforcing host and membership invariants."""

from __future__ import annotations

from dataclasses import dataclass, field

from app.domain.entities.match import GameSettings, Match
from app.domain.entities.player import Player, Team
from app.domain.exceptions import (
    PlayerNotFoundError,
    RoomFullError,
    UnauthorizedHostActionError,
)
from app.domain.value_objects import MatchStatus, RoomCode


@dataclass(slots=True)
class Room:
    id: str
    code: RoomCode
    invite_token: str
    host_player_id: str
    settings: GameSettings
    created_at_monotonic: float
    last_activity_monotonic: float
    is_multiplayer: bool = True
    players: dict[str, Player] = field(default_factory=dict)
    teams: dict[str, Team] = field(default_factory=dict)
    match: Match | None = None
    used_candidate_keys: set[str] = field(default_factory=set)
    revision: int = 0

    def add_player(self, player: Player) -> None:
        if str(player.id) not in self.players and len(self.players) >= self.settings.max_players:
            raise RoomFullError(f"Room {self.code} is full ({self.settings.max_players} players).")
        self.players[str(player.id)] = player

    def remove_player(self, player_id: str) -> Player | None:
        return self.players.pop(player_id, None)

    def require_player(self, player_id: str) -> Player:
        player = self.players.get(player_id)
        if player is None:
            raise PlayerNotFoundError(f"Player {player_id} is not in room {self.code}.")
        return player

    def require_host(self, player_id: str) -> Player:
        player = self.require_player(player_id)
        if player_id != self.host_player_id or not player.is_host:
            raise UnauthorizedHostActionError(
                "Only the authorized room host can perform this action."
            )
        return player

    def active_players(self) -> list[Player]:
        return [p for p in self.players.values() if not p.eliminated]

    def can_accept_late_join(self) -> bool:
        return self.match is None or self.match.status == MatchStatus.LOBBY
