"""A stand-in for the road server, so that tests never ask the real one."""

from __future__ import annotations

from itertools import pairwise
from typing import Any

from app.generator.road_tables import road_tables
from app.models import haversine_m

METERS_PER_SECOND = 20
Point = tuple[float, float]


def ask(service: str, travel_by: str, points: tuple[Point, ...], options: str) -> dict[str, Any]:
    """Roads are longer than straight lines, and longer still to the west."""
    assert travel_by in {"car", "bike", "foot"}
    assert len(points) >= 2

    def road(a: Point, b: Point) -> float:
        return 1.3 * haversine_m(a, b) + (50 if b[0] < a[0] else 0)

    if service == "table":
        assert options == "annotations=distance,duration"
        distances = [[road(a, b) for b in points] for a in points]
        return {
            "code": "Ok",
            "distances": distances,
            "durations": [[d / METERS_PER_SECOND for d in row] for row in distances],
            "sources": [{"distance": 12.5} for _ in points],
        }

    assert service == "route"
    assert "continue_straight=false" in options
    line, legs = [points[0]], []
    for a, b in pairwise(points):
        # A corner halfway; one step of no length between equal points, like the server.
        way = [b] if a == b else [(a[0], b[1]), b]
        line += way
        legs.append({"annotation": {"distance": [0.0] * len(way)}})
    return {
        "code": "Ok",
        "routes": [{"geometry": {"coordinates": [[*point] for point in line]}, "legs": legs}],
    }


def as_matrix(cfg: dict[str, Any], tables: dict[str, Any] | None = None) -> dict[str, Any]:
    """The same problem with its roads written out, for the checker."""
    if cfg.get("distance_metric") != "roads":
        return cfg
    tables = tables or road_tables(cfg, ask)
    return {
        **cfg,
        "distance_metric": "matrix",
        "distance_matrix": tables["distance_matrix"],
        "time_matrix": cfg.get("time_matrix") or tables["time_matrix"],
    }
