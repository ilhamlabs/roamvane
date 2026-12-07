"""Gameplay enumerations and configuration value objects."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

from app.domain.exceptions import InvalidGameSettingsError


class GameMode(StrEnum):
    CLASSIC = "CLASSIC"
    QUICK_PLAY = "QUICK_PLAY"
    COUNTRY_CHALLENGE = "COUNTRY_CHALLENGE"
    PRACTICE = "PRACTICE"
    PRIVATE_CLASSIC = "PRIVATE_CLASSIC"
    DUELS = "DUELS"
    TEAM_DUELS = "TEAM_DUELS"
    BATTLE_ROYALE = "BATTLE_ROYALE"
    CHALLENGE = "CHALLENGE"


class MovementMode(StrEnum):
    MOVING = "MOVING"
    NO_MOVE = "NO_MOVE"
    NMPZ = "NMPZ"


class MatchStatus(StrEnum):
    LOBBY = "LOBBY"
    PREPARING_ROUND = "PREPARING_ROUND"
    COUNTDOWN = "COUNTDOWN"
    ROUND_ACTIVE = "ROUND_ACTIVE"
    ROUND_FINISHED = "ROUND_FINISHED"
    ROUND_RESULTS = "ROUND_RESULTS"
    MATCH_FINISHED = "MATCH_FINISHED"
    CANCELLED = "CANCELLED"
    ABANDONED = "ABANDONED"


class TeamScoringRule(StrEnum):
    BEST_PLAYER = "BEST_PLAYER"
    AVERAGE = "AVERAGE"


@dataclass(frozen=True, slots=True)
class RoundDuration:
    seconds: int
    allow_untimed: bool = False

    def __post_init__(self) -> None:
        if self.seconds == 0:
            if not self.allow_untimed:
                raise InvalidGameSettingsError("Untimed rounds are only allowed in Practice mode.")
            return
        if self.seconds < 10 or self.seconds > 600:
            raise InvalidGameSettingsError(
                f"Round duration must be between 10 and 600 seconds, got {self.seconds}."
            )
