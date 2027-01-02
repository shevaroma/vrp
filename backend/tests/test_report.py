"""The functions that turn a plan into numbers, without a solver."""

from __future__ import annotations

from typing import Any

import pytest

from app.generator.report import Tables, cost_parts, levels, reconciled, route_report

Data = dict[str, Any]

# Times are half of the distances; node 0 is the depot.
TABLES = Tables(
    distances=[[0, 10, 20], [10, 0, 30], [20, 30, 0]],
    travel_time=lambda a, b, speed: TABLES.distances[a][b] // speed,
    service_times=[7, 3, 4],
    loading_times=[7, 0, 0],
    unloading_times=[2, 0, 0],
    window_ends=None,
    changes={"capacity": [0, 5, -2], "resource": [1, 1, 1]},
)
LIMITS = {"capacity": 6, "resource": None, "max_route_time": 90, "max_route_distance": 100}


@pytest.mark.parametrize(
    ("changes", "highest", "left"),
    [
        ([], 0, 0),
        ([0, 4, 6], 10, 10),
        ([0, 10, -10], 10, 0),
        ([0, -10, 10], 10, 10),  # nothing to give back yet
        ([3, -5, 4], 4, 4),
    ],
)
def test_levels(changes: list[int], highest: int, left: int) -> None:
    assert levels(changes) == (highest, left)


def test_route_report_splits_the_time() -> None:
    # Loading 7, 5 to stop 1, service 3, a break of 6, 15 to stop 2, service 4, 10 back, unloading 2
    breaks = [{"start": 15, "duration": 6}]
    report = route_report({}, [0, 1, 2, 0], [0, 12, 40, 60], breaks, LIMITS, TABLES, speed=2)

    assert report["distance"] == 60
    assert report["time_use"] == {
        "driving": 30,
        "service": 7,
        "loading": 9,
        "breaks": 6,
        "waiting": 8,
    }
    assert sum(report["time_use"].values()) == 60
    assert report["limits"] == [
        {"name": "capacity", "used": 5, "limit": 6},
        {"name": "resource", "used": 3, "limit": None},
        {"name": "max_route_time", "used": 60, "limit": 90},
        {"name": "max_route_distance", "used": 60, "limit": 100},
    ]
    assert "late" not in report
    assert "overtime" not in report


def test_route_report_without_times() -> None:
    report = route_report({}, [0, 2, 0], [], None, {}, TABLES, speed=1)
    assert report == {"distance": 40, "limits": []}


def test_route_report_counts_overtime_and_lateness() -> None:
    tables = TABLES._replace(window_ends=[None, 10, 50])
    vehicle = {"overtime": {"after": 45, "cost": 2}}
    report = route_report(vehicle, [0, 1, 2, 0], [0, 12, 40, 60], [], {}, tables, speed=2)
    assert (report["overtime"], report["late"], report["breaks"]) == (15, 2, [])


def parts_of(data: Data, routes: list[Data], **overrides: Any) -> dict[str, tuple[float, int]]:
    """Costs in tenths, so units(1) is 10."""
    given: Data = {
        "skipped": [],
        "resource_used": 0,
        "distance_cost": 0,
        "units": lambda value: round(value * 10),
        "precision": 10,
        **overrides,
    }
    found = cost_parts(data, routes, **given)
    return {part["name"]: (part["amount"], part["cost"]) for part in found}


def route(index: int = 0, **fields: Any) -> Data:
    return {"vehicle_index": index, "used": True, "distance": 0, **fields}


def test_distance_is_the_default_goal() -> None:
    routes = [route(distance=30), route(distance=12)]
    data: Data = {"vehicles": [{}]}
    assert parts_of(data, routes, distance_cost=420) == {"distance": (42, 420)}

    data["objective"] = {"weights": {"distance": 0, "vehicles_used": 3}}
    assert parts_of(data, routes) == {"vehicles_used": (2, 60)}


def test_each_goal_has_its_own_part() -> None:
    weights = {"vehicles_used": 1, "fixed_costs": 2, "total_time": 0.5, "minimize_max_route": 4}
    data = {
        "vehicles": [
            {"fixed_cost": 5, "overtime": {"after": 1, "cost": 3}},
            {"fixed_cost": 100},
            {"fixed_cost": 7},
        ],
        "objective": {"weights": {**weights, "tardiness": 2, "resource_usage": 1}},
        "penalties": [{"location_id": 1, "penalty": 9}],
    }
    routes = [
        route(0, time_use={"driving": 20}, overtime=19, late=3),
        route(1, used=False),
        route(2, time_use={"driving": 10}, late=0),
    ]
    assert parts_of(data, routes, skipped=[90], resource_used=6) == {
        "vehicles_used": (2, 20),
        "fixed_costs": (12, 240),
        "total_time": (30, 150),
        "overtime": (19, 570),
        "tardiness": (3, 60),
        "resource_usage": (6, 60),
        "minimize_max_route": (20, 800),
        "penalties": (1, 90),
    }


def test_longest_route_is_a_distance_without_times() -> None:
    data = {"vehicles": [{}], "objective": {"weights": {"minimize_max_route": 2}}}
    [part] = cost_parts(data, [route(distance=30), route(distance=40)], [], 0, 0, round, 1)
    assert part == {"name": "minimize_max_route", "measure": "distance", "amount": 40, "cost": 80}


def test_costs_that_miss_something_are_left_out() -> None:
    parts = [{"name": "distance", "cost": 125}, {"name": "overtime", "cost": 30}]
    assert reconciled(parts, 156, 10) is None
    assert reconciled(parts, 155, 10) == [
        {"name": "distance", "cost": 12.5},
        {"name": "overtime", "cost": 3},
    ]
