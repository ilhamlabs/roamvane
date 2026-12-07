"""Player and match ranking service."""

from __future__ import annotations

from app.domain.entities import MatchStanding, Player
from app.domain.value_objects import GameMode


class RankingService:
    """Ranks players according to mode-specific victory criteria."""

    @staticmethod
    def compute_standings(players: list[Player], *, mode: GameMode) -> list[MatchStanding]:
        if mode in (GameMode.DUELS, GameMode.TEAM_DUELS):
            ordered = sorted(
                players,
                key=lambda p: (
                    not p.eliminated,
                    p.health,
                    p.total_score,
                    p.display_name.lower(),
                ),
                reverse=True,
            )
        elif mode == GameMode.BATTLE_ROYALE:
            ordered = sorted(
                players,
                key=lambda p: (
                    not p.eliminated,
                    p.total_score,
                    p.display_name.lower(),
                ),
                reverse=True,
            )
        else:
            ordered = sorted(
                players,
                key=lambda p: (p.total_score, not p.eliminated, p.display_name.lower()),
                reverse=True,
            )

        return [
            MatchStanding(
                rank=idx + 1,
                player_id=str(player.id),
                display_name=player.display_name,
                total_score=player.total_score,
                team_id=player.team_id,
                remaining_health=(
                    player.health if mode in (GameMode.DUELS, GameMode.TEAM_DUELS) else None
                ),
                eliminated=player.eliminated,
            )
            for idx, player in enumerate(ordered)
        ]
