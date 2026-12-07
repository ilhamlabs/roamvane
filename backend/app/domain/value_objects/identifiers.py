"""Typed identifier value objects."""

from __future__ import annotations

import re
from dataclasses import dataclass

from app.domain.exceptions import InvalidRoomCodeError

_ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
_ROOM_CODE_RE = re.compile(f"^[{_ROOM_CODE_ALPHABET}]{{6}}$")


@dataclass(frozen=True, slots=True)
class RoomCode:
    value: str

    def __post_init__(self) -> None:
        normalized = self.value.strip().upper()
        if not _ROOM_CODE_RE.match(normalized):
            raise InvalidRoomCodeError(
                "Room code must be 6 characters from the unambiguous alphanumeric alphabet."
            )
        object.__setattr__(self, "value", normalized)

    def __str__(self) -> str:
        return self.value


@dataclass(frozen=True, slots=True)
class PlayerId:
    value: str

    def __post_init__(self) -> None:
        if not self.value or not self.value.strip():
            raise ValueError("PlayerId cannot be empty.")

    def __str__(self) -> str:
        return self.value


@dataclass(frozen=True, slots=True)
class MatchId:
    value: str

    def __post_init__(self) -> None:
        if not self.value or not self.value.strip():
            raise ValueError("MatchId cannot be empty.")

    def __str__(self) -> str:
        return self.value


@dataclass(frozen=True, slots=True)
class RoundId:
    value: str

    def __post_init__(self) -> None:
        if not self.value or not self.value.strip():
            raise ValueError("RoundId cannot be empty.")

    def __str__(self) -> str:
        return self.value
