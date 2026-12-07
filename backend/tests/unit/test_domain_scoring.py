"""Unit tests for domain value objects, distance, and scoring."""

from __future__ import annotations

import math

import pytest
from app.domain.exceptions import (
    InvalidCoordinatesError,
    InvalidGameSettingsError,
    InvalidRoomCodeError,
    ScoreOutOfRangeError,
)
from app.domain.services import DistanceCalculator, ScoringService
from app.domain.value_objects import Coordinates, Distance, RoomCode, Score


def test_coordinates_validation() -> None:
    c = Coordinates(lat=48.8566, lng=2.3522)
    assert c.lat == 48.8566
    with pytest.raises(InvalidCoordinatesError):
        Coordinates(lat=91.0, lng=0.0)
    with pytest.raises(InvalidCoordinatesError):
        Coordinates(lat=0.0, lng=-181.0)
    with pytest.raises(InvalidCoordinatesError):
        Coordinates(lat=math.nan, lng=0.0)
    with pytest.raises(InvalidCoordinatesError):
        Coordinates(lat=0.0, lng=math.inf)


def test_room_code_validation() -> None:
    code = RoomCode("ab23xy")
    assert str(code) == "AB23XY"
    for bad in ("ABC", "AB01OI", "ABCDEFG", "AB!234"):
        with pytest.raises(InvalidRoomCodeError):
            RoomCode(bad)


def test_haversine_identical_polar_and_dateline() -> None:
    paris = Coordinates(48.8566, 2.3522)
    assert DistanceCalculator.haversine(paris, paris).meters == 0.0

    north_pole = Coordinates(90.0, 0.0)
    south_pole = Coordinates(-90.0, 0.0)
    pole_dist = DistanceCalculator.haversine(north_pole, south_pole)
    assert 20_000_000.0 < pole_dist.meters < 20_040_000.0

    west_idl = Coordinates(0.0, 179.9)
    east_idl = Coordinates(0.0, -179.9)
    idl_dist = DistanceCalculator.haversine(west_idl, east_idl)
    assert 20_000.0 < idl_dist.meters < 25_000.0


def test_scoring_boundaries_and_map_scale() -> None:
    perfect = ScoringService.calculate_round_score(Distance(0.0), scale_km=2000.0)
    assert perfect.value == 5000

    far = ScoringService.calculate_round_score(Distance(20_000_000.0), scale_km=2000.0)
    assert 0 <= far.value <= 1

    world_mid = ScoringService.calculate_round_score(Distance(500_000.0), scale_km=2000.0)
    country_mid = ScoringService.calculate_round_score(Distance(500_000.0), scale_km=250.0)
    assert world_mid.value > country_mid.value

    with pytest.raises(InvalidGameSettingsError):
        ScoringService.calculate_round_score(Distance(1000.0), scale_km=0.0)

    with pytest.raises(ScoreOutOfRangeError):
        Score(5001)
