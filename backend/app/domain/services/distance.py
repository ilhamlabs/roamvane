"""Haversine great-circle distance calculator."""

from __future__ import annotations

import math

from app.domain.value_objects import Coordinates, Distance

EARTH_RADIUS_METERS = 6_371_000.0


class DistanceCalculator:
    """Computes great-circle distances between WGS-84 coordinates."""

    @staticmethod
    def haversine(origin: Coordinates, target: Coordinates) -> Distance:
        lat1 = math.radians(origin.lat)
        lng1 = math.radians(origin.lng)
        lat2 = math.radians(target.lat)
        lng2 = math.radians(target.lng)

        d_lat = lat2 - lat1
        d_lng = lng2 - lng1

        sin_lat = math.sin(d_lat / 2.0)
        sin_lng = math.sin(d_lng / 2.0)
        a = sin_lat * sin_lat + math.cos(lat1) * math.cos(lat2) * sin_lng * sin_lng
        # Clamp against floating-point overshoot > 1.0 on antipodal points
        a = min(1.0, max(0.0, a))
        c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
        return Distance(meters=EARTH_RADIUS_METERS * c)
