"""Exponential distance-based scoring service."""

from __future__ import annotations

import math

from app.domain.exceptions import InvalidGameSettingsError
from app.domain.value_objects import (
    MAX_CLASSIC_ROUND_SCORE,
    MIN_CLASSIC_ROUND_SCORE,
    Distance,
    Score,
)


class ScoringService:
    """Calculates Roamvane round scores using an exponential decay curve."""

    @staticmethod
    def calculate_round_score(
        distance: Distance,
        *,
        scale_km: float,
        max_score: int = MAX_CLASSIC_ROUND_SCORE,
    ) -> Score:
        if not math.isfinite(scale_km) or scale_km <= 0.0:
            raise InvalidGameSettingsError(f"scale_km must be positive, got {scale_km}.")
        if distance.meters == 0.0:
            return Score(value=max_score, max_value=max_score)
        raw = round(max_score * math.exp(-distance.kilometers / scale_km))
        clamped = max(MIN_CLASSIC_ROUND_SCORE, min(max_score, raw))
        return Score(value=clamped, max_value=max_score)
