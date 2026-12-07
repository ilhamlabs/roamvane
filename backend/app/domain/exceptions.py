"""Domain-level exceptions with zero external framework coupling."""


class DomainError(Exception):
    """Base exception for all domain invariant violations."""

    code: str = "DOMAIN_ERROR"

    def __init__(self, message: str, *, code: str | None = None) -> None:
        super().__init__(message)
        if code is not None:
            self.code = code


class InvalidCoordinatesError(DomainError):
    code = "INVALID_COORDINATES"


class InvalidRoomCodeError(DomainError):
    code = "INVALID_ROOM_CODE"


class InvalidGameSettingsError(DomainError):
    code = "INVALID_GAME_SETTINGS"


class InvalidStateTransitionError(DomainError):
    code = "INVALID_STATE_TRANSITION"


class UnauthorizedHostActionError(DomainError):
    code = "UNAUTHORIZED_HOST_ACTION"


class DuplicateGuessError(DomainError):
    code = "DUPLICATE_GUESS"


class RoundClosedError(DomainError):
    code = "ROUND_CLOSED"


class PlayerEliminatedError(DomainError):
    code = "PLAYER_ELIMINATED"


class RoomFullError(DomainError):
    code = "ROOM_FULL"


class PlayerNotFoundError(DomainError):
    code = "PLAYER_NOT_FOUND"


class InvalidPanoramaError(DomainError):
    code = "INVALID_PANORAMA"


class ScoreOutOfRangeError(DomainError):
    code = "SCORE_OUT_OF_RANGE"
