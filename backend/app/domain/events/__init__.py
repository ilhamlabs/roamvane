"""Pure domain event markers."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True, slots=True)
class DomainEvent:
    event_type: str
    room_id: str
    round_id: str | None = None
    payload: dict[str, Any] = field(default_factory=dict)
