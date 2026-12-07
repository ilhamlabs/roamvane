"""Explicit deterministic match state machine."""

from __future__ import annotations

from app.domain.exceptions import InvalidStateTransitionError
from app.domain.value_objects import MatchStatus

_ALLOWED_TRANSITIONS: dict[MatchStatus, frozenset[MatchStatus]] = {
    MatchStatus.LOBBY: frozenset(
        {MatchStatus.PREPARING_ROUND, MatchStatus.CANCELLED, MatchStatus.ABANDONED}
    ),
    MatchStatus.PREPARING_ROUND: frozenset(
        {
            MatchStatus.PREPARING_ROUND,
            MatchStatus.COUNTDOWN,
            MatchStatus.ROUND_ACTIVE,
            MatchStatus.CANCELLED,
            MatchStatus.ABANDONED,
        }
    ),
    MatchStatus.COUNTDOWN: frozenset(
        {MatchStatus.ROUND_ACTIVE, MatchStatus.CANCELLED, MatchStatus.ABANDONED}
    ),
    MatchStatus.ROUND_ACTIVE: frozenset(
        {MatchStatus.ROUND_FINISHED, MatchStatus.CANCELLED, MatchStatus.ABANDONED}
    ),
    MatchStatus.ROUND_FINISHED: frozenset(
        {MatchStatus.ROUND_RESULTS, MatchStatus.CANCELLED, MatchStatus.ABANDONED}
    ),
    MatchStatus.ROUND_RESULTS: frozenset(
        {
            MatchStatus.PREPARING_ROUND,
            MatchStatus.MATCH_FINISHED,
            MatchStatus.CANCELLED,
            MatchStatus.ABANDONED,
        }
    ),
    MatchStatus.MATCH_FINISHED: frozenset(),
    MatchStatus.CANCELLED: frozenset(),
    MatchStatus.ABANDONED: frozenset(),
}


class MatchStateMachine:
    """Enforces valid match status transitions."""

    @staticmethod
    def can_transition(current: MatchStatus, target: MatchStatus) -> bool:
        return target in _ALLOWED_TRANSITIONS[current]

    @staticmethod
    def transition(current: MatchStatus, target: MatchStatus) -> MatchStatus:
        if not MatchStateMachine.can_transition(current, target):
            raise InvalidStateTransitionError(
                f"Invalid match state transition from {current.value} to {target.value}."
            )
        return target
