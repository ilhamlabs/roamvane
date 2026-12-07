"""Player profile, statistics, match history, and custom map use cases."""

from __future__ import annotations

import re
from typing import Any

from app.application.ports import (
    LocationCandidate,
    LocationCandidateProvider,
    MapDescriptor,
    MatchRepository,
    StatisticsRepository,
)
from app.domain.exceptions import DomainError
from app.domain.value_objects import Coordinates

_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,48}$")


class ProfileUseCases:
    """Manages local player profile, statistics, match history, and custom maps."""

    def __init__(
        self,
        *,
        stats_repo: StatisticsRepository,
        match_repo: MatchRepository,
        location_provider: LocationCandidateProvider,
    ) -> None:
        self._stats = stats_repo
        self._matches = match_repo
        self._locations = location_provider

    async def get_profile(self, player_id: str) -> dict[str, Any]:
        return await self._stats.get_player_profile(player_id)

    async def update_profile(
        self,
        player_id: str,
        *,
        display_name: str,
        preferred_theme: str,
        preferred_map_id: str,
        preferred_movement: str,
        avatar_color: str,
    ) -> dict[str, Any]:
        return await self._stats.update_player_profile(
            player_id,
            display_name=display_name.strip()[:32] or "Explorer",
            preferred_theme=preferred_theme if preferred_theme in ("dark", "light") else "dark",
            preferred_map_id=preferred_map_id,
            preferred_movement=preferred_movement,
            avatar_color=avatar_color,
        )

    async def get_statistics(self, player_id: str) -> dict[str, Any]:
        summary = await self._stats.get_player_statistics(player_id)
        recent = await self._matches.list_recent_matches(player_id, limit=25)
        return {"summary": summary, "recent_matches": recent}

    async def get_match_results(self, match_id: str) -> dict[str, Any] | None:
        return await self._matches.get_match_result(match_id)

    async def list_maps(self) -> list[MapDescriptor]:
        return await self._locations.list_maps()

    async def import_custom_map(
        self,
        *,
        map_id: str,
        name: str,
        description: str,
        default_scale_km: float,
        source_attribution: str,
        raw_coordinates: list[dict[str, Any]],
    ) -> MapDescriptor:
        slug = map_id.strip().lower()
        if not _SLUG_RE.match(slug):
            raise DomainError(
                "Custom map ID must be 2-49 lowercase alphanumeric, '-' or '_' characters.",
                code="INVALID_MAP_ID",
            )
        if not raw_coordinates:
            raise DomainError("Custom map must include at least one coordinate.", code="EMPTY_MAP")
        if len(raw_coordinates) > 5000:
            raise DomainError("Custom map cannot exceed 5,000 coordinates.", code="MAP_TOO_LARGE")

        parsed: list[LocationCandidate] = []
        for idx, item in enumerate(raw_coordinates):
            coords = Coordinates(lat=float(item["lat"]), lng=float(item["lng"]))
            parsed.append(
                LocationCandidate(
                    lat=coords.lat,
                    lng=coords.lng,
                    country_code=str(item.get("country_code", "CUSTOM"))[:8],
                    region="custom",
                    urban_tier=str(item.get("urban_tier", "mixed"))[:16],
                    label=str(item.get("label", f"Spot {idx + 1}"))[:64],
                )
            )

        return await self._locations.import_custom_map(
            map_id=slug,
            name=name.strip()[:64] or slug,
            description=description.strip()[:240],
            default_scale_km=max(1.0, min(5000.0, float(default_scale_km))),
            source_attribution=source_attribution.strip()[:160] or "User-supplied dataset",
            coordinates=parsed,
        )
