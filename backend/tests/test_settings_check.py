"""Warnings about settings that change nothing."""

from __future__ import annotations

import itertools
import random
import re
from collections import Counter
from typing import Any

import pytest

from app.generator.report import levels
from app.generator.settings_check import setting_warnings

from .conftest import line_locations, solve


def config(**overrides: Any) -> dict[str, Any]:
    return {"locations": line_locations([0, 10, 20]), "vehicles": [{"id": 1}], **overrides}


def with_location(node: int, **fields: Any) -> dict[str, Any]:
    cfg = config()
    cfg["locations"][node].update(fields)
    return cfg


@pytest.mark.parametrize(
    ("cfg", "message"),
    [
        (config(vehicles=[{"id": 1, "fixed_cost": 9}]), "without a `fixed_costs` weight"),
        (config(vehicles=[{"id": 1, "capacity": 9}]), "unless `constraints.capacity` is `true`"),
        (with_location(1, time_window=[0, 9]), "unless `constraints.time_windows` is `true`"),
        (config(constraints={"time_windows": True}), "no location has one"),
        (
            config(distance_metric="matrix", distance_matrix=[[1] * 3] * 3, distance_scale=10),
            "distance scale has no effect",
        ),
        (with_location(1, service_time=5), "no effect from: `service_time`"),
        (config(time_matrix=[[1] * 3] * 3), "no effect from: `time_matrix`"),
        (with_location(1, goods="food"), "Goods have no effect unless `keep_apart`"),
        (config(constraints={"last_in_first_out": True}), "no effect without `pickups_deliveries`"),
        (
            config(
                vehicles=[{"id": 1, "overtime": {"after": 60, "cost": 1}}],
                constraints={"max_route_time": 60},
            ),
            "`overtime` has no effect for vehicle 1, because the longest route time isn't above",
        ),
        (
            config(
                vehicles=[
                    {
                        "id": number,
                        "max_route_time": 60,
                        "break_after": {"work_time": 90, "duration": 5},
                    }
                    for number in range(1, 6)
                ]
            ),
            "`break_after` has no effect for vehicles 1, 2, 3 and 2 more, because",
        ),
        (
            {**with_location(1, goods="food"), "keep_apart": [["food", "paint"]]},
            "goods that no location has: `paint`",
        ),
        (config(time_unit="minutes"), "`time_unit` has no effect unless"),
        (
            with_location(1, allowed_vehicle_ids=[], name="Shop"),
            r"allows every vehicle: location 1 \(Shop\)",
        ),
        (
            config(depot_id=0, vehicles=[{"id": 1, "start_id": 1, "end_id": 1}]),
            "No vehicle uses the depot, location 0",
        ),
        (
            config(vehicles=[{"id": 1, "start_id": 1, "end_id": 1}]),
            "location 0, so it is visited as a stop",
        ),
        (
            config(
                resources={"usage": [0, 1, 1], "capacities": [5]},
                objective={"weights": {"distance": 1, "resource_usage": 1}},
            ),
            "`resource_usage` weight doesn't change the routes",
        ),
    ],
)
def test_setting_without_effect_gets_a_warning(cfg: dict[str, Any], message: str) -> None:
    result = solve(cfg)

    assert result["status"] == "success"
    [warning] = result["warnings"]
    assert re.search(message, warning)
    assert re.fullmatch(r"[A-Z`].*\.", warning)


def test_uneven_pair_demands_get_a_warning() -> None:
    cfg = with_location(1, demand=2)
    cfg.update(
        constraints={"capacity": True},
        vehicles=[{"id": 1, "capacity": 5}],
        pickups_deliveries=[{"pickup_id": 1, "delivery_id": 2}],
    )
    assert "the larger counts for both: location 1" in solve(cfg)["warnings"][0]

    cfg["locations"][2]["demand"] = 2
    assert solve(cfg)["warnings"] == []


def test_breaks_use_times() -> None:
    cfg = with_location(1, service_time=5)
    cfg["vehicles"][0]["breaks"] = [{"duration": 5, "time_window": [0, 9]}]
    assert solve(cfg)["warnings"] == []


@pytest.mark.parametrize(
    "rule",
    [
        {"break_after": {"work_time": 30, "duration": 5}},
        {"overtime": {"after": 30, "cost": 1}, "max_route_time": 90},
    ],
)
def test_breaks_after_work_and_overtime_use_times(rule: dict[str, Any]) -> None:
    cfg = with_location(1, service_time=5)
    cfg["vehicles"][0].update(rule)
    assert solve(cfg)["warnings"] == []


def test_longest_rides_use_times() -> None:
    cfg = with_location(1, service_time=5)
    cfg["pickups_deliveries"] = [{"pickup_id": 1, "delivery_id": 2, "max_ride_time": 10}]
    assert solve(cfg)["warnings"] == []


def test_settings_turned_off_on_purpose_get_no_warning() -> None:
    cfg = with_location(1, time_window=[0, 9], demand=3)
    cfg["vehicles"][0]["capacity"] = 1
    cfg["constraints"] = {"capacity": False, "time_windows": False}
    assert solve(cfg)["warnings"] == []


CONSTANT_COST = "`resource_usage` weight doesn't change the routes"


def with_usage(usage: list[int], capacity: int = 10, **overrides: Any) -> dict[str, Any]:
    return {
        "locations": line_locations(list(range(len(usage)))),
        "vehicles": [{"id": 1}],
        "resources": {"usage": usage, "capacities": [capacity]},
        "objective": {"weights": {"distance": 1, "resource_usage": 1}},
        **overrides,
    }


def test_refills_make_the_resource_cost_depend_on_the_order() -> None:
    cfg = with_usage([0, -10, 10])
    result = solve(cfg)
    assert result["routes"][0]["location_ids"] == [0, 2, 1, 0]
    assert result["objective"] == result["total_distance"]  # everything is given back
    assert result["warnings"] == []

    cfg["objective"] = {"weights": {"distance": 1}}
    assert solve(cfg)["routes"][0]["location_ids"] == [0, 1, 2, 0]


def test_resource_cost_is_constant_without_refills() -> None:
    [warning] = solve(with_usage([0, 4, 6]))["warnings"]
    assert CONSTANT_COST in warning


def resource_costs(cfg: dict[str, Any]) -> set[int]:
    """What the vehicles can have in use at the end, over every way to serve the stops."""
    usage, vehicles = cfg["resources"]["usage"], len(cfg["vehicles"])
    found = set()
    for order in itertools.permutations(range(1, len(usage))):
        for cuts in itertools.combinations_with_replacement(range(len(order) + 1), vehicles - 1):
            edges = [0, *cuts, len(order)]
            routes = [order[a:b] for a, b in itertools.pairwise(edges)]
            found.add(sum(levels([usage[i] for i in (0, *route)])[1] for route in routes if route))
    return found


def test_resource_warning_is_right_for_every_plan() -> None:
    rnd = random.Random(1)
    seen = Counter()
    for _ in range(300):
        usage = [rnd.choice([0, 0, 3, -3])] + [rnd.choice([0, 2, 5, -4]) for _ in range(3)]
        vehicles = [{"id": i} for i in range(rnd.randint(1, 2))]
        cfg = with_usage(usage, vehicles=vehicles)
        warned = any(CONSTANT_COST in warning for warning in setting_warnings(cfg))
        constant = len(resource_costs(cfg)) == 1
        assert constant or not warned, usage
        seen[warned, constant] += 1
    assert seen[True, True] > 20
    assert seen[False, False] > 20
