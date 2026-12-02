"""Compare with the exact optimum on instances small enough to enumerate.

Finding the best routes is NP-hard, so only tiny instances have a known right answer:
dynamic programming over every subset of stops (Held-Karp), which takes exponential time.
"""

from __future__ import annotations

import functools
import math
import random
from typing import Any

import pytest

from app.models import RoutingConfig

from .checker import distance_matrix
from .conftest import solve

CASES = [(9, 1), (8, 3)]  # (stops, vehicles): one route, and routes split by capacity
# (stops, vehicles, seed) where the default search stops above the optimum (OR-Tools 9.15),
# so guided local search has something to improve.
SUBOPTIMAL = [(9, 1, 52), (9, 1, 57), (8, 3, 10), (8, 3, 19)]


def instance(seed: int, stops: int, vehicles: int) -> dict[str, Any]:
    """Random points; with several vehicles, demands and a capacity that forces a split."""
    rnd = random.Random(seed)
    locations = [
        {"id": i, "x": rnd.randint(0, 100), "y": rnd.randint(0, 100)} for i in range(stops + 1)
    ]
    cfg: dict[str, Any] = {"locations": locations, "vehicles": [{"id": v} for v in range(vehicles)]}
    if vehicles > 1:
        demands = [rnd.randint(1, 4) for _ in range(stops)]
        for location, demand in zip(locations[1:], demands, strict=True):
            location["demand"] = demand
        capacity = max(*demands, math.ceil(0.4 * sum(demands)))
        for vehicle in cfg["vehicles"]:
            vehicle["capacity"] = capacity
        cfg["constraints"] = {"capacity": True}
    return cfg


def optimum(cfg: dict[str, Any]) -> int:
    """Shortest total distance that serves every stop within the vehicles and capacity."""
    data = RoutingConfig.model_validate(cfg).model_dump(mode="json")
    dist, _ = distance_matrix(data)
    stops = len(data["locations"]) - 1
    tours = tour_lengths(dist, stops)
    demand = [location["demand"] or 0 for location in data["locations"][1:]]
    loads = [sum(d for i, d in enumerate(demand) if mask >> i & 1) for mask in range(1 << stops)]
    capacity = data["vehicles"][0]["capacity"] if data["constraints"]["capacity"] else math.inf

    @functools.cache
    def cheapest(mask: int, vehicles: int) -> float:
        """Serve the stops in `mask` with at most `vehicles` routes."""
        if not mask:
            return 0
        if not vehicles:
            return math.inf
        first = mask & -mask  # some route serves the lowest stop: try each one
        rest, best, others = mask ^ first, math.inf, mask ^ first
        while True:
            route = others | first
            if loads[route] <= capacity:
                best = min(best, tours[route] + cheapest(mask ^ route, vehicles - 1))
            if not others:
                return best
            others = (others - 1) & rest

    best = cheapest((1 << stops) - 1, len(data["vehicles"]))
    assert best < math.inf, "no routes serve every stop"
    return int(best)


def tour_lengths(dist: list[list[int]], stops: int) -> list[float]:
    """Shortest round trip from depot 0 through each subset of stops 1..stops, by bitmask."""
    path: dict[tuple[int, int], int] = {}  # (subset, last stop) -> shortest path from the depot
    tours = [0.0] * (1 << stops)
    for mask in range(1, 1 << stops):
        members = [i for i in range(stops) if mask >> i & 1]
        for last in members:
            before = mask ^ (1 << last)
            path[mask, last] = (
                min(
                    path[before, prev] + dist[prev + 1][last + 1]
                    for prev in members
                    if prev != last
                )
                if before
                else dist[0][last + 1]
            )
        tours[mask] = min(path[mask, last] + dist[last + 1][0] for last in members)
    return tours


def test_exact_optimum_of_a_known_instance() -> None:
    # A unit square around the depot: the best tour walks the perimeter.
    square = [(0, 0), (0, 10), (10, 10), (10, 0)]
    cfg = {
        "locations": [{"id": i, "x": x, "y": y} for i, (x, y) in enumerate(square)],
        "vehicles": [{"id": 1}],
    }
    assert optimum(cfg) == 40


@pytest.mark.parametrize("seed", range(10))
@pytest.mark.parametrize(("stops", "vehicles"), CASES)
def test_default_search_never_beats_the_optimum(stops: int, vehicles: int, seed: int) -> None:
    cfg = instance(seed, stops, vehicles)
    result = solve(cfg)  # also checked against every constraint

    assert result["status"] == "success"
    assert result["objective"] >= optimum(cfg)


@pytest.mark.parametrize(("stops", "vehicles", "seed"), SUBOPTIMAL)
def test_guided_local_search_reaches_the_optimum(stops: int, vehicles: int, seed: int) -> None:
    cfg = instance(seed, stops, vehicles)
    cfg["solver_options"] = {
        "local_search_metaheuristic": "GUIDED_LOCAL_SEARCH",
        "time_limit_seconds": 1,
    }

    assert solve(cfg)["objective"] == optimum(cfg)
