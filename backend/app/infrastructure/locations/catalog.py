"""Independent location candidate catalog with weighted sampling and custom maps."""

from __future__ import annotations

import json
import random
from pathlib import Path

from app.application.ports import (
    LocationCandidate,
    LocationCandidateProvider,
    MapDescriptor,
    RandomNumberGenerator,
)
from app.domain.exceptions import InvalidGameSettingsError
from app.infrastructure.persistence.sqlite.repositories import SqliteCustomMapStore

_MAP_DEFINITIONS: list[tuple[str, str, str, str, float, str | None, str | None]] = [
    (
        "world",
        "World",
        "Global mix weighted across inhabited regions.",
        "Global",
        2000.0,
        None,
        None,
    ),
    (
        "europe",
        "Europe",
        "Capitals and scenic routes across Europe.",
        "Continent",
        550.0,
        "europe",
        None,
    ),
    (
        "asia",
        "Asia",
        "East, South, and Southeast Asian cities.",
        "Continent",
        900.0,
        "asia",
        None,
    ),
    (
        "north_america",
        "North America",
        "United States, Canada, and Mexico.",
        "Continent",
        850.0,
        "north_america",
        None,
    ),
    (
        "south_america",
        "South America",
        "Andean and southern cone destinations.",
        "Continent",
        800.0,
        "south_america",
        None,
    ),
    (
        "africa",
        "Africa",
        "Southern, East, and West African cities.",
        "Continent",
        850.0,
        "africa",
        None,
    ),
    (
        "oceania",
        "Oceania",
        "Australian and New Zealand spots.",
        "Continent",
        700.0,
        "oceania",
        None,
    ),
    ("germany", "Germany", "German cities and historic towns.", "Country", 220.0, None, "DE"),
    (
        "india",
        "India",
        "Major Indian metropolitan and regional hubs.",
        "Country",
        400.0,
        None,
        "IN",
    ),
    (
        "united_states",
        "United States",
        "Across US states from coast to coast.",
        "Country",
        650.0,
        None,
        "US",
    ),
    (
        "united_kingdom",
        "United Kingdom",
        "England, Scotland, Wales, and NI.",
        "Country",
        200.0,
        None,
        "GB",
    ),
    (
        "france",
        "France",
        "French regions, cities, and mountain valleys.",
        "Country",
        240.0,
        None,
        "FR",
    ),
    (
        "japan",
        "Japan",
        "Japanese prefectures from Hokkaido to Okinawa.",
        "Country",
        260.0,
        None,
        "JP",
    ),
    (
        "australia",
        "Australia",
        "Coastal capitals and regional Australia.",
        "Country",
        600.0,
        None,
        "AU",
    ),
    ("brazil", "Brazil", "Brazilian coastal and inland cities.", "Country", 550.0, None, "BR"),
    ("canada", "Canada", "Canadian provinces and mountain towns.", "Country", 650.0, None, "CA"),
    ("spain", "Spain", "Iberian cities and regional centers.", "Country", 240.0, None, "ES"),
    ("italy", "Italy", "Italian peninsula and alpine towns.", "Country", 240.0, None, "IT"),
]


class BuiltInLocationCatalog(LocationCandidateProvider):
    """Samples candidates from open-data coordinates and SQLite custom maps."""

    def __init__(
        self,
        *,
        rng: RandomNumberGenerator,
        custom_map_store: SqliteCustomMapStore | None = None,
        dataset_path: Path | None = None,
        urban_fraction: float = 0.65,
    ) -> None:
        self._rng = rng
        if not 0 <= urban_fraction <= 1:
            raise ValueError("urban_fraction must be between zero and one")
        self._urban_fraction = urban_fraction
        self._custom_store = custom_map_store
        path = dataset_path or (Path(__file__).resolve().parent / "dataset.json")
        raw = json.loads(path.read_text(encoding="utf-8"))
        self._entries: list[LocationCandidate] = [
            LocationCandidate(
                lat=float(item["lat"]),
                lng=float(item["lng"]),
                country_code=str(item["country_code"]),
                region=str(item["region"]),
                urban_tier=str(item["urban_tier"]),
                label=str(item.get("label", "")),
            )
            for item in raw
        ]
        self._builtin_index: dict[str, tuple[MapDescriptor, list[LocationCandidate]]] = {}
        for map_id, name, desc, cat, scale, region_filter, cc_filter in _MAP_DEFINITIONS:
            filtered = [
                c
                for c in self._entries
                if (region_filter is None or c.region == region_filter)
                and (cc_filter is None or c.country_code == cc_filter)
            ]
            descriptor = MapDescriptor(
                id=map_id,
                name=name,
                description=desc,
                category=cat,
                default_scale_km=scale,
                candidate_count=len(filtered),
                is_custom=False,
                source_attribution="Made with Natural Earth (public domain)",
            )
            self._builtin_index[map_id] = (descriptor, filtered)

    async def list_maps(self) -> list[MapDescriptor]:
        maps = [desc for desc, _ in self._builtin_index.values()]
        if self._custom_store is not None:
            maps.extend(await self._custom_store.list_custom_maps())
        return maps

    async def get_map(self, map_id: str) -> MapDescriptor | None:
        if map_id in self._builtin_index:
            return self._builtin_index[map_id][0]
        if self._custom_store is not None:
            for item in await self._custom_store.list_custom_maps():
                if item.id == map_id:
                    return item
        return None

    async def sample_candidate(
        self,
        map_id: str,
        *,
        exclude_keys: set[str],
        seed: int | None = None,
        round_index: int = 0,
    ) -> LocationCandidate:
        if map_id in self._builtin_index:
            pool = self._builtin_index[map_id][1]
        elif self._custom_store is not None:
            pool = await self._custom_store.get_custom_map_coordinates(map_id)
        else:
            pool = []

        if not pool:
            raise InvalidGameSettingsError(f"Map '{map_id}' has no available candidates.")

        available = [c for c in pool if c.key not in exclude_keys]
        if not available:
            available = pool

        seed_rng = random.Random(seed + round_index) if seed is not None else None  # noqa: S311
        # Slight weighting: avoid concentrating solely in one country on continent/world maps
        chosen = self._weighted_pick(available, seed_rng=seed_rng)
        return chosen

    def _weighted_pick(
        self, pool: list[LocationCandidate], *, seed_rng: random.Random | None
    ) -> LocationCandidate:
        by_country: dict[str, list[LocationCandidate]] = {}
        for item in pool:
            by_country.setdefault(item.country_code, []).append(item)
        countries = list(by_country.keys())
        country = str(self._rng.choice(countries, seed_rng=seed_rng))
        country_pool = by_country[country]
        urban = self._rng.choice(range(10_000), seed_rng=seed_rng) < self._urban_fraction * 10_000
        tier = [item for item in country_pool if (item.urban_tier == "urban") == urban]
        return self._rng.choice(tier or country_pool, seed_rng=seed_rng)  # type: ignore[no-any-return]

    async def import_custom_map(
        self,
        *,
        map_id: str,
        name: str,
        description: str,
        default_scale_km: float,
        source_attribution: str,
        coordinates: list[LocationCandidate],
    ) -> MapDescriptor:
        if self._custom_store is None:
            raise RuntimeError("Custom map persistence store is not configured.")
        return await self._custom_store.save_custom_map(
            map_id=map_id,
            name=name,
            description=description,
            default_scale_km=default_scale_km,
            source_attribution=source_attribution,
            coordinates=coordinates,
        )
