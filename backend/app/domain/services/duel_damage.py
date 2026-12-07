"""Duels and Team Duels damage calculation."""

from __future__ import annotations

from app.domain.value_objects import TeamScoringRule


class DuelDamageCalculator:
    """Computes round multipliers and health damage for Duels and Team Duels."""

    @staticmethod
    def round_multiplier(round_index: int) -> float:
        """0-based round index -> progressive multiplier."""
        if round_index < 4:
            return 1.0
        if round_index < 6:
            return 1.5
        if round_index < 8:
            return 2.0
        if round_index < 10:
            return 2.5
        return 3.0

    @staticmethod
    def compute_damage(score_a: int, score_b: int, *, round_index: int) -> tuple[int, int]:
        """Returns (damage_to_a, damage_to_b) for a pair of scores."""
        multiplier = DuelDamageCalculator.round_multiplier(round_index)
        diff = abs(score_a - score_b)
        damage = round(diff * multiplier)
        if score_a > score_b:
            return (0, damage)
        if score_b > score_a:
            return (damage, 0)
        return (0, 0)

    @staticmethod
    def aggregate_team_score(scores: list[int], rule: TeamScoringRule) -> int:
        if not scores:
            return 0
        if rule == TeamScoringRule.AVERAGE:
            return round(sum(scores) / len(scores))
        return max(scores)
