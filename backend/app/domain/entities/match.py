"""GameSettings, Guess, Round, RoundResult, Match, and MatchResult domain entities."""

from __future__ import annotations

import math
from dataclasses import dataclass, field, replace

from app.domain.exceptions import (
    DuplicateGuessError,
    InvalidGameSettingsError,
    InvalidPanoramaError,
    PlayerEliminatedError,
    RoundClosedError,
)
from app.domain.value_objects import (
    Coordinates,
    Distance,
    GameMode,
    MatchId,
    MatchStatus,
    MovementMode,
    RoundDuration,
    RoundId,
    Score,
    TeamScoringRule,
)


@dataclass(slots=True)
class GameSettings:
    mode: GameMode = GameMode.CLASSIC
    map_id: str = "world"
    round_count: int = 5
    round_duration_sec: int = 120
    movement_mode: MovementMode = MovementMode.MOVING
    max_players: int = 20
    auto_advance: bool = False
    results_duration_sec: int = 10
    score_scale_km: float = 2000.0
    starting_health: int = 6000
    team_scoring_rule: TeamScoringRule = TeamScoringRule.BEST_PLAYER
    seed: int | None = None
    default_heading: float = 0.0
    default_pitch: float = 0.0

    def validate(self) -> None:
        if not self.map_id.strip():
            raise InvalidGameSettingsError("map_id cannot be empty.")
        allow_untimed = self.mode == GameMode.PRACTICE
        RoundDuration(self.round_duration_sec, allow_untimed=allow_untimed)
        if self.mode != GameMode.PRACTICE and (self.round_count < 1 or self.round_count > 50):
            raise InvalidGameSettingsError(
                f"round_count must be between 1 and 50, got {self.round_count}."
            )
        if self.max_players < 1 or self.max_players > 50:
            raise InvalidGameSettingsError(
                f"max_players must be between 1 and 50, got {self.max_players}."
            )
        if not math.isfinite(self.score_scale_km) or self.score_scale_km <= 0:
            raise InvalidGameSettingsError("score_scale_km must be positive.")
        if self.starting_health < 500 or self.starting_health > 50000:
            raise InvalidGameSettingsError("starting_health must be between 500 and 50000.")
        if self.results_duration_sec < 3 or self.results_duration_sec > 120:
            raise InvalidGameSettingsError("results_duration_sec must be between 3 and 120.")
        if not math.isfinite(self.default_heading) or not math.isfinite(self.default_pitch):
            raise InvalidGameSettingsError("Starting orientation must be finite.")


@dataclass(frozen=True, slots=True)
class Guess:
    player_id: str
    round_id: RoundId
    coordinates: Coordinates
    submitted_at_monotonic: float
    is_final: bool = True


@dataclass(frozen=True, slots=True)
class PlayerRoundOutcome:
    player_id: str
    display_name: str
    guess_coords: Coordinates | None
    distance: Distance | None
    score: Score
    team_id: str | None = None
    damage_taken: int = 0
    eliminated_this_round: bool = False
    remaining_health: int | None = None


@dataclass(frozen=True, slots=True)
class RoundResult:
    round_id: RoundId
    round_index: int
    actual_coords: Coordinates
    pano_id: str
    outcomes: list[PlayerRoundOutcome]


@dataclass(frozen=True, slots=True)
class MatchStanding:
    rank: int
    player_id: str
    display_name: str
    total_score: int
    team_id: str | None = None
    remaining_health: int | None = None
    eliminated: bool = False


@dataclass(frozen=True, slots=True)
class MatchResult:
    match_id: MatchId
    mode: GameMode
    map_id: str
    movement_mode: MovementMode
    rounds_played: int
    winner_player_id: str | None
    winner_team_id: str | None
    standings: list[MatchStanding]


@dataclass(slots=True)
class Round:
    id: RoundId
    index: int
    candidate_coords: Coordinates
    candidate_country_code: str | None = None
    resolved_pano_id: str | None = None
    actual_coords: Coordinates | None = None
    heading: float = 0.0
    pitch: float = 0.0
    deadline_monotonic: float | None = None
    started_at_monotonic: float | None = None
    is_closed: bool = False
    prep_attempts: int = 0
    guesses: dict[str, Guess] = field(default_factory=dict)
    result: RoundResult | None = None

    def attach_panorama(
        self,
        *,
        pano_id: str,
        actual_coords: Coordinates,
        heading: float = 0.0,
        pitch: float = 0.0,
    ) -> None:
        cleaned_pano = pano_id.strip()
        if not cleaned_pano or len(cleaned_pano) > 128:
            raise InvalidPanoramaError("Panorama ID must be a non-empty string (<=128 chars).")
        if not math.isfinite(heading) or not math.isfinite(pitch):
            raise InvalidPanoramaError("Panorama orientation must be finite.")
        self.resolved_pano_id = cleaned_pano
        self.actual_coords = actual_coords
        self.heading = heading % 360.0
        self.pitch = max(-90.0, min(90.0, pitch))

    def record_guess(self, guess: Guess, *, player_eliminated: bool = False) -> None:
        if player_eliminated:
            raise PlayerEliminatedError("Eliminated players cannot submit guesses.")
        if self.is_closed:
            raise RoundClosedError("Cannot submit a guess after the round has closed.")
        existing = self.guesses.get(guess.player_id)
        if existing is not None and existing.is_final:
            raise DuplicateGuessError("Player has already submitted a final guess for this round.")
        self.guesses[guess.player_id] = guess

    def close(self) -> None:
        """Lock the latest selected pin for every player before scoring."""
        self.guesses = {
            player_id: guess if guess.is_final else replace(guess, is_final=True)
            for player_id, guess in self.guesses.items()
        }
        self.is_closed = True


@dataclass(slots=True)
class Match:
    id: MatchId
    settings: GameSettings
    status: MatchStatus = MatchStatus.LOBBY
    rounds: list[Round] = field(default_factory=list)
    current_round_index: int = -1
    started_at_epoch_ms: int | None = None
    finished_at_epoch_ms: int | None = None
    result: MatchResult | None = None

    @property
    def current_round(self) -> Round | None:
        if 0 <= self.current_round_index < len(self.rounds):
            return self.rounds[self.current_round_index]
        return None
