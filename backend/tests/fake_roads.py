"""A stand-in for the road server, so that tests never ask the real one."""

from __future__ import annotations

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

    assert service == "table"
    assert options == "annotations=distance,duration"
    distances = [[road(a, b) for b in points] for a in points]
    return {
        "code": "Ok",
        "distances": distances,
        "durations": [[d / METERS_PER_SECOND for d in row] for row in distances],
        "sources": [{"distance": 12.5} for _ in points],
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
