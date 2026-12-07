"""Location candidates must be reproducible and distinct until a map is exhausted."""

from app.infrastructure.configuration.clock_rng import SecureRandomNumberGenerator
from app.infrastructure.locations.catalog import BuiltInLocationCatalog


async def test_seeded_selection_is_reproducible_without_repeated_candidates() -> None:
    catalog = BuiltInLocationCatalog(rng=SecureRandomNumberGenerator())
    used: set[str] = set()
    for index in range(10):
        first = await catalog.sample_candidate(
            "germany", exclude_keys=used, seed=42, round_index=index
        )
        second = await catalog.sample_candidate(
            "germany", exclude_keys=used, seed=42, round_index=index
        )
        assert first == second
        assert first.country_code == "DE"
        assert first.key not in used
        used.add(first.key)
