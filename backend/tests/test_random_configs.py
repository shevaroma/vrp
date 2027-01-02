"""Random small configs that mix every feature; conftest.solve checks each success."""

from __future__ import annotations

import itertools
import random
from typing import Any

import pytest

from app.models import FirstSolutionStrategy, RoutingConfig

from .checker import distance_matrix, travel_time
from .conftest import solve

SEEDS = range(200)
STRATEGIES = tuple(strategy.value for strategy in FirstSolutionStrategy)
MAIN_FEATURES = (
    "capacity",
    "time_windows",
    "pickup_delivery",
    "longest_ride",
    "goods_apart",
    "multi_depot",
    "loading_slots",
    "skills",
    "optional_stops",
    "resources",
    "max_route_time",
    "max_route_distance",
    "breaks",
    "breaks_after_work",
    "overtime",
    "last_in_first_out",
    "service_time",
    "haversine",
    "matrix",
    "time_matrix",
    "tardiness",
    "total_time",
)


def random_config(seed: int) -> dict[str, Any]:
    """A valid config of 4-9 locations and 1-3 vehicles; each feature is on at random."""
    rnd = random.Random(seed)
    n, m = rnd.randint(4, 9), rnd.randint(1, 3)
    metric = rnd.choices(["euclidean", "haversine", "matrix"], weights=[6, 2, 2])[0]
    if metric == "haversine":  # longitude/latitude within about 15 km
        points = [
            (round(30.45 + 0.15 * rnd.random(), 4), round(50.4 + 0.1 * rnd.random(), 4))
            for _ in range(n)
        ]
    else:
        points = [(rnd.randint(0, 100), rnd.randint(0, 100)) for _ in range(n)]
    if rnd.random() < 0.15:  # two stops at the same place
        a, b = rnd.sample(range(1, n), 2)
        points[b] = points[a]
    ids = random.Random(-1 - seed).sample(range(2 * n), n)  # some equal another's position
    locations: list[dict[str, Any]] = [
        {"id": location_id, "x": x, "y": y} for location_id, (x, y) in zip(ids, points, strict=True)
    ]
    vehicles: list[dict[str, Any]] = [{"id": 10 + v} for v in range(m)]
    cfg: dict[str, Any] = {"locations": locations, "vehicles": vehicles, "distance_metric": metric}
    if metric == "matrix":
        cfg["distance_matrix"] = _random_matrix(rnd, n, zero_share=0.05)
    elif metric == "euclidean" and rnd.random() < 0.25:
        cfg["distance_scale"] = rnd.choice([10, 1000])

    unit = 20.0 if metric == "haversine" else 1.0  # distance per time unit
    if rnd.random() < 0.15:
        cfg["time_matrix"] = _random_matrix(rnd, n)
    else:
        if rnd.random() < 0.25:
            cfg["speed"] = unit * rnd.choice([0.5, 2, 3])
        elif metric == "haversine":
            cfg["speed"] = unit
        if rnd.random() < 0.2:
            rnd.choice(vehicles)["speed"] = unit * rnd.choice([0.5, 2, 4])
    if rnd.random() < 0.25:
        for vehicle in vehicles:
            if rnd.random() < 0.6:
                vehicle["start_id"] = ids[rnd.randrange(n)]
            if rnd.random() < 0.6:
                vehicle["end_id"] = ids[rnd.randrange(n)]
    if seed % 4 == 0:
        cfg["depot_id"] = ids[seed % n]
    depot = cfg.get("depot_id", ids[0])
    depots = {ids.index(v.get(key, depot)) for v in vehicles for key in ("start_id", "end_id")}
    unused_depot = {ids.index(cfg["depot_id"])} - depots if "depot_id" in cfg else set()
    stops = [node for node in range(n) if node not in depots | unused_depot]

    # Time windows and route limits are scaled to the instance's longest trip.
    dist, scale = distance_matrix(cfg)
    trip = max(
        1,
        *(travel_time(cfg, v)(a, b) for v in vehicles for a in range(n) for b in range(n)),
    )
    longest_arc = max(1, *map(max, dist)) / scale
    if rnd.random() < 0.3:
        for node in stops:
            locations[node]["service_time"] = rnd.randint(0, trip // 5)
    constraints: dict[str, Any] = {}
    if rnd.random() < 0.5:
        constraints["capacity"] = True
        for node in stops:
            locations[node]["demand"] = rnd.randint(0, 4)
        for node in depots:
            locations[node]["demand"] = 5  # must not count
        for vehicle in vehicles:
            if rnd.random() < 0.85:
                vehicle["capacity"] = rnd.randint(4, 14)
    if rnd.random() < 0.45:
        constraints["time_windows"] = True
        for node in stops:
            if rnd.random() < 0.7:
                opens = rnd.randint(0, 3 * trip)
                locations[node]["time_window"] = [opens, opens + rnd.randint(trip, 5 * trip)]
        if rnd.random() < 0.3:
            for node in depots:
                locations[node]["time_window"] = [0, rnd.randint(6 * trip, 20 * trip)]
    if rnd.random() < 0.2:
        constraints["max_route_distance"] = round(rnd.uniform(1.5, 4) * longest_arc, 2)
    if rnd.random() < 0.1:
        rnd.choice(vehicles)["max_route_distance"] = round(rnd.uniform(1, 3) * longest_arc, 2)
    if rnd.random() < 0.2:
        constraints["max_route_time"] = round(rnd.uniform(2, 6) * trip)
    if rnd.random() < 0.1:
        rnd.choice(vehicles)["max_route_time"] = round(rnd.uniform(1, 4) * trip)
    cfg["constraints"] = constraints
    more = random.Random(-1000 - seed)  # keeps the rest of each config as it was
    if more.random() < 0.35:
        for vehicle in vehicles:
            starts = sorted(more.randint(0, 4 * trip) for _ in range(more.randint(0, 2)))
            vehicle["breaks"] = [
                {
                    "duration": more.randint(1, max(1, trip // 2)),
                    "time_window": [start, start + more.randint(number * trip, 3 * trip)],
                }
                for number, start in enumerate(starts)
            ]

    if rnd.random() < 0.25:
        for node in depots:
            locations[node].update(
                loading_slots=rnd.randint(1, 2),
                loading_time=rnd.randint(0, trip // 4),
                unloading_time=rnd.randint(0, trip // 4),
            )
    if rnd.random() < 0.2:
        for node in stops:
            if rnd.random() < 0.4:
                locations[node]["skills"] = [rnd.choice("ab")]
        for vehicle in vehicles:
            vehicle["skills"] = rnd.sample(["a", "b"], rnd.randint(0, 2))
    if rnd.random() < 0.15:
        for node in stops:
            if rnd.random() < 0.3:
                locations[node]["allowed_vehicle_ids"] = rnd.sample(
                    [v["id"] for v in vehicles], rnd.randint(1, m)
                )
    if rnd.random() < 0.3 and len(stops) >= 2:
        order = rnd.sample(stops, len(stops))
        pairs = min(len(stops) // 2, rnd.randint(1, 3))
        cfg["pickups_deliveries"] = [
            {"pickup_id": ids[order[2 * k]], "delivery_id": ids[order[2 * k + 1]]}
            for k in range(pairs)
        ]
        if more.random() < 0.8:
            for pair in cfg["pickups_deliveries"]:
                pair["max_ride_time"] = more.randint(trip // 2, 3 * trip)
        if constraints.get("capacity"):  # with pairs, capacity counts pair loads only
            paired = set(order[: 2 * pairs])
            for node in stops:
                if node not in paired:
                    locations[node]["demand"] = 0
    if more.random() < 0.35:
        for node in stops:
            locations[node]["goods"] = more.choice(["food", "paint", "glue", None])
        by_id = {loc["id"]: loc for loc in locations}
        for pair in cfg.get("pickups_deliveries") or []:
            by_id[pair["delivery_id"]]["goods"] = by_id[pair["pickup_id"]]["goods"]
        cfg["keep_apart"] = [["food", "paint"], ["paint", "glue"]][: more.randint(1, 2)]
    if rnd.random() < 0.25 and stops:
        top = 3 * max(1, *map(max, dist))
        dropped = rnd.sample(stops, rnd.randint(1, min(2, len(stops))))
        cfg["penalties"] = [
            {"location_id": ids[node], "penalty": rnd.randint(1, top)} for node in dropped
        ]
    if rnd.random() < 0.2:
        cfg["allow_partial_solution"] = True
    if rnd.random() < 0.25:
        cfg["resources"] = {
            "usage": [rnd.randint(-1, 3) for _ in range(n)],
            "capacities": [rnd.randint(3, 12) for _ in range(m)],
        }

    if rnd.random() < 0.6:
        weights: dict[str, float] = {}
        if rnd.random() < 0.7:
            weights["distance"] = rnd.choice([0.5, 1, 1, 2])
        if rnd.random() < 0.3:
            weights["vehicles_used"] = rnd.randint(1, 20)
        if rnd.random() < 0.3:
            weights["fixed_costs"] = rnd.choice([0.5, 1, 2])
            for vehicle in vehicles:
                vehicle["fixed_cost"] = rnd.randint(0, 50)
        if rnd.random() < 0.25:
            weights["total_time"] = rnd.randint(1, 3)
        if constraints.get("time_windows") and rnd.random() < 0.3:
            weights["tardiness"] = rnd.randint(1, 5)
        if "resources" in cfg and rnd.random() < 0.3:
            weights["resource_usage"] = rnd.randint(1, 2)
        if rnd.random() < 0.2:
            weights["minimize_max_route"] = rnd.randint(1, 5)
        cfg["objective"] = {"weights": weights}
    rules = random.Random(-2000 - seed)  # these came later, too
    if rules.random() < 0.3:
        longest_work = max(
            loc.get(field) or 0
            for loc in locations
            for field in ("service_time", "loading_time", "unloading_time")
        )
        for vehicle in vehicles:
            if not vehicle.get("breaks"):
                vehicle["break_after"] = {
                    "work_time": max(longest_work, rules.randint(trip // 2, 4 * trip)) + 1,
                    "duration": rules.randint(1, max(1, trip // 2)),
                }
    if rules.random() < 0.3:
        for vehicle in vehicles:
            if rules.random() < 0.7:
                after = rules.randint(0, 4 * trip)
                vehicle["overtime"] = {"after": after, "cost": rules.choice([0.5, 1, 3])}
    if rules.random() < 0.6:
        constraints["last_in_first_out"] = True
    cfg["solver_options"] = {"time_limit_seconds": 1}
    if rnd.random() < 0.2:
        cfg["solver_options"]["first_solution_strategy"] = rnd.choice(STRATEGIES)
    return cfg


def _random_matrix(rnd: random.Random, n: int, zero_share: float = 0.0) -> list[list[int]]:
    return [
        [0 if a == b else rnd.randint(0 if rnd.random() < zero_share else 1, 60) for b in range(n)]
        for a in range(n)
    ]


def features(raw: dict[str, Any]) -> set[str]:
    cfg = RoutingConfig.model_validate(raw)
    weights = cfg.objective.weights or {}
    checks = {
        "capacity": cfg.constraints.capacity,
        "time_windows": cfg.constraints.time_windows
        and any(loc.time_window for loc in cfg.locations),
        "pickup_delivery": cfg.pickups_deliveries,
        "longest_ride": any(pair.max_ride_time for pair in cfg.pickups_deliveries or []),
        "goods_apart": cfg.keep_apart,
        "multi_depot": len(cfg.depot_ids()) > 1,
        "loading_slots": any(loc.loading_slots for loc in cfg.locations),
        "skills": any(loc.skills or loc.allowed_vehicle_ids for loc in cfg.locations),
        "optional_stops": cfg.penalties or cfg.allow_partial_solution,
        "resources": cfg.resources,
        "max_route_time": cfg.constraints.max_route_time
        or any(v.max_route_time for v in cfg.vehicles),
        "max_route_distance": cfg.constraints.max_route_distance
        or any(v.max_route_distance for v in cfg.vehicles),
        "breaks": any(v.breaks for v in cfg.vehicles),
        "breaks_after_work": any(v.break_after for v in cfg.vehicles),
        "overtime": any(v.overtime for v in cfg.vehicles),
        "last_in_first_out": cfg.constraints.last_in_first_out and cfg.pickups_deliveries,
        "service_time": any(loc.service_time for loc in cfg.locations),
        "haversine": cfg.distance_metric == "haversine",
        "matrix": cfg.distance_metric == "matrix",
        "time_matrix": cfg.time_matrix,
        "tardiness": weights.get("tardiness"),
        "total_time": weights.get("total_time"),
    }
    return {name for name, on in checks.items() if on}


@pytest.mark.parametrize("seed", SEEDS)
def test_random_config_solves_within_its_constraints(seed: int) -> None:
    result = solve(random_config(seed))  # a success is checked against every constraint

    if result["status"] == "error":
        # The only error a valid config can get: a stop no vehicle may serve.
        assert result["message"].startswith("No vehicle may serve location")
    else:
        assert result["status"] in {"success", "no_solution"}


def on_roads(cfg: dict[str, Any]) -> dict[str, Any]:
    """A haversine config by road; the stand-in's trips take about as long."""
    for item in (cfg, *cfg["vehicles"]):
        item.pop("speed", None)
    return {**cfg, "distance_metric": "roads", "road_options": {"time_unit": "seconds"}}


@pytest.mark.parametrize(
    "seed", [seed for seed in SEEDS if random_config(seed)["distance_metric"] == "haversine"]
)
def test_random_config_solves_on_roads(seed: int) -> None:
    result = solve(on_roads(random_config(seed)))

    if result["status"] == "error":
        assert result["message"].startswith("No vehicle may serve location")
    else:
        assert result["status"] in {"success", "no_solution"}


def test_random_configs_combine_the_main_features() -> None:
    seen = [features(random_config(seed)) for seed in SEEDS]
    together = {pair for found in seen for pair in itertools.combinations(sorted(found), 2)}
    exclusive = {("haversine", "matrix")}
    missing = [
        pair
        for pair in itertools.combinations(sorted(MAIN_FEATURES), 2)
        if pair not in together and pair not in exclusive
    ]
    assert not missing
