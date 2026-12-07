"""Geographical value objects."""

from __future__ import annotations

import math
from dataclasses import dataclass

from app.domain.exceptions import InvalidCoordinatesError, ScoreOutOfRangeError

MIN_CLASSIC_ROUND_SCORE = 0
MAX_CLASSIC_ROUND_SCORE = 5000


@dataclass(frozen=True, slots=True)
class Coordinates:
    lat: float
    lng: float

    def __post_init__(self) -> None:
        if not (math.isfinite(self.lat) and math.isfinite(self.lng)):
            raise InvalidCoordinatesError("Coordinates must be finite numbers.")
        if self.lat < -90.0 or self.lat > 90.0:
            raise InvalidCoordinatesError(f"Latitude out of range [-90, 90]: {self.lat}")
        if self.lng < -180.0 or self.lng > 180.0:
            raise InvalidCoordinatesError(f"Longitude out of range [-180, 180]: {self.lng}")


@dataclass(frozen=True, slots=True)
class Distance:
    meters: float

    def __post_init__(self) -> None:
        if not math.isfinite(self.meters) or self.meters < 0.0:
            raise ValueError(f"Distance must be finite and non-negative, got {self.meters}")

    @property
    def kilometers(self) -> float:
        return self.meters / 1000.0


@dataclass(frozen=True, slots=True)
class Score:
    value: int
    max_value: int = MAX_CLASSIC_ROUND_SCORE

    def __post_init__(self) -> None:
        if self.value < MIN_CLASSIC_ROUND_SCORE or self.value > self.max_value:
            raise ScoreOutOfRangeError(
                f"Score {self.value} outside permitted range [0, {self.max_value}]."
            )
