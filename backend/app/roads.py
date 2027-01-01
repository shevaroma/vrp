"""Real roads for solves in the app: spaced, remembered requests, and lines for the map."""

from __future__ import annotations

import math
import threading
import time
from functools import lru_cache
from itertools import accumulate, pairwise
from typing import TYPE_CHECKING, Any

from app.generator.road_tables import RoadServerError, ask_road_server, road_tables

if TYPE_CHECKING:
    from app.models import RoutingConfig, SolveSuccess

SECONDS_BETWEEN_REQUESTS = 1.0  # the server's rule

Point = tuple[float, float]

_turn = threading.Lock()
_next_request = 0.0


@lru_cache(maxsize=64)
def _ask(service: str, travel_by: str, points: tuple[Point, ...], options: str) -> dict[str, Any]:
    global _next_request
    with _turn:
        time.sleep(max(0.0, _next_request - time.monotonic()))
        _next_request = time.monotonic() + SECONDS_BETWEEN_REQUESTS
    return ask_road_server(service, travel_by, points, options)


def tables(config: dict[str, Any]) -> dict[str, Any]:
    try:
        return road_tables(config, _ask)
    except RoadServerError:
        _ask.cache_clear()  # don't remember a bad answer
        raise


def add_lines(cfg: RoutingConfig, result: SolveSuccess) -> None:
    """Set each used route's `path`; one request covers all of them."""
    by_id = {loc.id: (loc.x or 0.0, loc.y or 0.0) for loc in cfg.locations}
    used = [route for route in result.routes if len(set(route.location_ids)) > 1]
    if not used:
        return
    chain = tuple(by_id[stop] for route in used for stop in route.location_ids)
    travel_by = cfg.road_options.travel_by if cfg.road_options else "car"
    reply = _ask(
        "route",
        travel_by,
        chain,
        # Vehicles may turn around at a stop, as in the table.
        "overview=full&geometries=geojson&annotations=distance&continue_straight=false",
    )
    try:
        line = [(float(x), float(y)) for x, y in reply["routes"][0]["geometry"]["coordinates"]]
        steps = [len(leg["annotation"]["distance"]) for leg in reply["routes"][0]["legs"]]
    except (KeyError, IndexError, TypeError, ValueError):
        line, steps = [], []
    if not line or len(steps) != len(chain) - 1:
        _ask.cache_clear()
        raise RoadServerError("The road server sent no usable lines.")

    detail = _extent(line) / 1000
    ends = [0, *accumulate(steps)]
    legs = [_thin_out(line[a : b + 1], detail) for a, b in pairwise(ends)]
    first = 0
    for route in used:
        last = first + len(route.location_ids) - 1
        route.path = legs[first:last]
        first = last + 1  # skip the leg to the next route's start


def _extent(line: list[Point]) -> float:
    xs, ys = zip(*line, strict=True)
    return max(max(xs) - min(xs), max(ys) - min(ys))


def _thin_out(line: list[Point], detail: float) -> list[Point]:
    """Leave out points too close to the last one to be seen on the map."""
    kept = line[:1]
    for point in line[1:-1]:
        if math.dist(point, kept[-1]) >= detail:
            kept.append(point)
    return [*kept, *line[-1:]]
