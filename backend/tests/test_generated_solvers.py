"""Run generated solvers end to end and check the routes they return."""

from __future__ import annotations

import copy
import itertools
import json
import math
import random
import re
import subprocess
import sys
import time
from typing import TYPE_CHECKING, Any

import pytest
from ortools.constraint_solver import pywrapcp

from app.models import MAX_NUMBER, FirstSolutionStrategy, RoutingConfig

from .checker import assert_feasible
from .conftest import generate, line_locations, route_of, solve

if TYPE_CHECKING:
    from collections.abc import Callable
    from pathlib import Path


def served(result: dict[str, Any]) -> list[int]:
    return sorted(n for r in result["routes"] for n in r["location_ids"][1:-1])


# --- capacity -------------------------------------------------------------


def test_capacity_limits_each_route(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "capacity": 10}, {"id": 2, "capacity": 10}],
        "constraints": {"capacity": True},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert served(result) == [1, 2, 3, 4]


def test_capacity_too_small_has_no_solution(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "capacity": 1}],
        "constraints": {"capacity": True},
    }
    assert solve(cfg)["status"] == "no_solution"


def test_too_little_capacity_is_reported_without_a_search() -> None:
    cfg: dict[str, Any] = {
        "locations": line_locations([0, 10, 20, 30], demand=5),
        "vehicles": [{"id": 1, "capacity": 7}, {"id": 2, "capacity": 7}],
        "constraints": {"capacity": True},
        "solver_options": {
            "local_search_metaheuristic": "GUIDED_LOCAL_SEARCH",
            "time_limit_seconds": 60,
        },
    }
    started = time.monotonic()
    result = solve(cfg)
    assert time.monotonic() - started < 30
    assert (result["status"], result["solver_status"]) == ("no_solution", 3)
    assert result["warnings"] == []
    assert result["reason"] == (
        "The stops have a `demand` of 15 together, but the vehicles have a `capacity` of only 14. "
        "Add vehicles, raise their capacity, or allow partial solutions."
    )


@pytest.mark.parametrize(
    "change",
    [
        {"allow_partial_solution": True},
        {"penalties": [{"location_id": 1, "penalty": 5}]},
        {"vehicles": [{"id": 1, "capacity": 7}, {"id": 2}]},
        {"pickups_deliveries": [{"pickup_id": 1, "delivery_id": 2}]},
    ],
)
def test_capacity_total_counts_only_when_it_decides(change: dict[str, Any]) -> None:
    cfg = {
        "locations": line_locations([0, 10, 20], demand=5),
        "vehicles": [{"id": 1, "capacity": 7}],
        "constraints": {"capacity": True},
    }
    assert solve(cfg | change)["status"] == "success"


@pytest.mark.parametrize("pairs", [None, [{"pickup_id": 1, "delivery_id": 2}]])
def test_depot_demand_does_not_use_capacity(pairs: list[dict[str, int]] | None) -> None:
    locations = line_locations([0, 10, 20], demand=5)
    locations[0]["demand"] = 5
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1, "capacity": 10}],
        "constraints": {"capacity": True},
        "pickups_deliveries": pairs,
    }
    assert solve(cfg)["status"] == "success"


def test_capacity_flag_off_ignores_vehicle_capacity(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "capacity": 1}],
        "constraints": {"capacity": False},
    }
    assert solve(cfg)["status"] == "success"


def test_negative_string_demand_in_raw_config_is_rejected(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "capacity": 100}],
        "constraints": {"capacity": True},
    }
    raw = json.loads(json.dumps(cfg))
    raw["locations"][1]["demand"] = "-5"
    result = solve(cfg, raw_cfg=raw)

    assert result["status"] == "error"
    assert "`location 1 demand` cannot be negative" in result["message"]


# --- depots ---------------------------------------------------------------


def test_vehicle_starts_and_ends_at_its_own_depot(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [
            {"id": 1, "start_id": 0, "end_id": 0},
            {"id": 2, "start_id": 4, "end_id": 4},
        ],
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert route_of(result, 1)[0] == 4
    assert route_of(result, 1)[-1] == 4
    assert served(result) == [1, 2, 3]


def test_depot_time_window_applies_to_every_vehicle(line5: list[dict[str, Any]]) -> None:
    line5[0]["time_window"] = [100, 1000]
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "capacity": 10}, {"id": 2, "capacity": 10}],
        "constraints": {"capacity": True, "time_windows": True},
    }
    assert solve(cfg)["status"] == "success"  # the checker holds every start to the window


def test_depot_loading_slots_serialize_departures() -> None:
    locations = line_locations([0, 10, -10], demand=5)
    locations[0].update({"loading_slots": 1, "loading_time": 10})
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1, "capacity": 5}, {"id": 2, "capacity": 5}],
        "constraints": {"capacity": True},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    departures = sorted(r["arrival_times"][0] for r in result["routes"])
    assert departures[1] - departures[0] >= 10


def test_depot_with_two_slots_lets_vehicles_load_together() -> None:
    locations = line_locations([0, 10, -10], demand=5)
    locations[0].update({"loading_slots": 2, "loading_time": 10})
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1, "capacity": 5}, {"id": 2, "capacity": 5}],
        "constraints": {"capacity": True},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert {r["arrival_times"][0] for r in result["routes"]} == {0}
    # loading time counts toward the route: depart after 10, travel 10 there and back
    assert all(r["arrival_times"][-1] == 30 for r in result["routes"])


def test_unloading_slots_serialize_returns() -> None:
    locations = line_locations([0, 10, -10], demand=5)
    locations[0].update({"loading_slots": 1, "unloading_time": 10})
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1, "capacity": 5}, {"id": 2, "capacity": 5}],
        "constraints": {"capacity": True},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    # Both trips take 20; each ends with 10 of unloading, one vehicle at a time.
    returns = sorted(r["arrival_times"][-1] for r in result["routes"])
    assert returns[0] >= 30
    assert returns[1] - returns[0] >= 10


# --- time -----------------------------------------------------------------


def test_vehicle_can_wait_for_a_time_window() -> None:
    locations = line_locations([0, 10, 20])
    locations[1]["time_window"] = [0, 15]
    locations[2]["time_window"] = [100, 110]
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "constraints": {"time_windows": True},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    route = result["routes"][0]
    arrival = dict(zip(route["location_ids"][1:-1], route["arrival_times"][1:-1], strict=True))
    assert arrival[1] <= 15
    assert 100 <= arrival[2] <= 110


def test_service_time_delays_the_next_stop() -> None:
    locations = line_locations([0, 10, 20])
    locations[1].update({"service_time": 5, "time_window": [0, 15]})  # so it is served first
    cfg = {"locations": locations, "vehicles": [{"id": 1}], "constraints": {"time_windows": True}}
    result = solve(cfg)

    assert result["routes"][0]["location_ids"] == [0, 1, 2, 0]
    assert result["routes"][0]["arrival_times"] == [0, 10, 25, 45]


def test_max_route_time_limits_duration_not_clock_time() -> None:
    locations = line_locations([0, 10])
    locations[1]["time_window"] = [100, 110]
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "constraints": {"time_windows": True, "max_route_time": 30},
    }
    assert solve(cfg)["status"] == "success"

    cfg["constraints"]["max_route_time"] = 10
    assert solve(cfg)["status"] == "no_solution"


# --- driver breaks --------------------------------------------------------


def with_breaks(
    locations: list[dict[str, Any]], *breaks: tuple[int, list[int]], **settings: Any
) -> dict[str, Any]:
    """One vehicle with breaks, each given as its length and window."""
    items = [{"duration": duration, "time_window": window} for duration, window in breaks]
    return {"locations": locations, "vehicles": [{"id": 1, "breaks": items}], **settings}


def test_break_interrupts_driving() -> None:
    route = solve(with_breaks(line_locations([0, 100]), (10, [20, 30])))["routes"][0]

    assert route["breaks"] == [{"start": 20, "duration": 10}]
    assert route["arrival_times"] == [0, 110, 210]


def test_break_comes_before_or_after_the_work_at_a_stop() -> None:
    locations = line_locations([0, 10])
    locations[1]["service_time"] = 50
    route = solve(with_breaks(locations, (10, [20, 30])))["routes"][0]

    assert route["breaks"] == [{"start": 20, "duration": 10}]
    assert route["arrival_times"] == [0, 30, 90]  # the vehicle waits for the break


def test_break_does_not_interrupt_unloading() -> None:
    locations = line_locations([0, 50])
    locations[0]["unloading_time"] = 20  # from 100 to 120 without the break
    route = solve(with_breaks(locations, (10, [105, 110])))["routes"][0]

    assert route["breaks"] == [{"start": 105, "duration": 10}]
    assert route["arrival_times"] == [0, 50, 135]


def test_two_breaks_are_never_at_once() -> None:
    breaks = ((10, [10, 30]), (10, [10, 30]))
    route = solve(with_breaks(line_locations([0, 100]), *breaks))["routes"][0]

    first, second = route["breaks"]
    assert second["start"] >= first["start"] + 10
    assert route["arrival_times"] == [0, 120, 220]


def test_break_after_the_route_is_left_out() -> None:
    route = solve(with_breaks(line_locations([0, 100]), (10, [150, 199])))["routes"][0]
    assert route["breaks"] == [{"start": 150, "duration": 10}]
    assert route["arrival_times"] == [0, 100, 210]

    # The vehicle is back at 200, in time for the break.
    route = solve(with_breaks(line_locations([0, 100]), (10, [150, 200])))["routes"][0]
    assert route["breaks"] == []
    assert route["arrival_times"] == [0, 100, 200]


def test_break_counts_toward_the_route_time() -> None:
    cfg = with_breaks(line_locations([0, 100]), (10, [20, 30]), constraints={"max_route_time": 205})
    route = solve(cfg)["routes"][0]

    assert route["breaks"] == []  # it is over when the route starts, which is no later than needed
    assert route["arrival_times"] == [30, 130, 230]


def test_break_can_make_a_time_window_impossible() -> None:
    locations = line_locations([0, 100])
    locations[1]["time_window"] = [0, 105]
    windows = {"constraints": {"time_windows": True}}

    assert solve(with_breaks(locations, (5, [20, 30]), **windows))["status"] == "success"
    assert solve(with_breaks(locations, (10, [20, 30]), **windows))["status"] == "no_solution"


def test_unused_vehicle_needs_no_break() -> None:
    locations = line_locations([0, 10, 20])
    locations[0]["time_window"] = [0, 50]
    cfg = with_breaks(locations, (60, [0, 0]), constraints={"time_windows": True})
    cfg["vehicles"][0]["end_id"] = 2  # its break would be neither before nor after this trip
    cfg["vehicles"].append({"id": 2, "end_id": 2})
    idle, used = solve(cfg)["routes"]

    assert not idle["used"]
    assert "breaks" not in idle
    assert used["location_ids"] == [0, 1, 2]


# --- breaks after work ----------------------------------------------------


def with_break_after(
    locations: list[dict[str, Any]], work_time: int, duration: int, **settings: Any
) -> dict[str, Any]:
    rule = {"work_time": work_time, "duration": duration}
    return {"locations": locations, "vehicles": [{"id": 1, "break_after": rule}], **settings}


def test_break_comes_after_the_work_time() -> None:
    [route] = solve(with_break_after(line_locations([0, 100]), 80, 10))["routes"]

    assert route["breaks"] == [{"start": 80, "duration": 10}, {"start": 170, "duration": 10}]
    assert route["arrival_times"] == [0, 110, 220]


def test_no_break_after_as_much_work_as_allowed() -> None:
    [route] = solve(with_break_after(line_locations([0, 40]), 80, 10))["routes"]

    assert route["breaks"] == []
    assert route["arrival_times"] == [0, 40, 80]


@pytest.mark.parametrize("vehicle", [{}, {"overtime": {"after": 500, "cost": 1}}])
def test_break_after_work_comes_before_a_long_stop(vehicle: dict[str, Any]) -> None:
    locations = line_locations([0, 60])
    locations[1]["service_time"] = 30
    cfg = with_break_after(locations, 80, 10)
    cfg["vehicles"][0].update(vehicle)
    [route] = solve(cfg)["routes"]

    # Right on arrival: waiting until 80 would only make the route longer.
    assert [item["start"] for item in route["breaks"]] == [60, 150]
    assert route["arrival_times"] == [0, 70, 170]


def test_break_after_work_comes_before_unloading() -> None:
    locations = line_locations([0, 30])
    locations[0]["unloading_time"] = 40
    [route] = solve(with_break_after(locations, 80, 10))["routes"]

    assert route["breaks"] == [{"start": 60, "duration": 10}]
    assert route["arrival_times"] == [0, 30, 110]


@pytest.mark.parametrize(
    ("weights", "times"),
    [({"distance": 1}, [0, 100, 130]), ({"distance": 1, "total_time": 1}, [70, 100, 130])],
)
def test_waiting_counts_as_work(weights: dict[str, int], times: list[int]) -> None:
    locations = line_locations([0, 30])
    locations[1]["time_window"] = [100, 120]
    cfg = with_break_after(locations, 80, 10, constraints={"time_windows": True})
    [route] = solve({**cfg, "objective": {"weights": weights}})["routes"]

    assert route["arrival_times"] == times
    assert len(route["breaks"]) == (times[0] == 0)


def test_breaks_after_work_count_toward_the_route_time() -> None:
    for limit, status in ((220, "success"), (219, "no_solution")):
        cfg = with_break_after(line_locations([0, 100]), 80, 10)
        cfg["constraints"] = {"max_route_time": limit}
        assert solve(cfg)["status"] == status


def test_each_vehicle_has_its_own_work_time() -> None:
    locations = line_locations([0, 50, -50])
    cfg = with_break_after(locations, 60, 10, objective={"weights": {"minimize_max_route": 1}})
    cfg["vehicles"] += [
        {"id": 2, "break_after": {"work_time": 30, "duration": 5}},
        {"id": 3, "end_id": 2, "start_id": 2},
    ]
    first, second, third = solve(cfg)["routes"]

    assert not third["used"]
    assert third.get("breaks", []) == []
    for route, pauses in ((first, [60]), (second, [30, 65, 100])):
        if route["used"]:
            assert [item["start"] for item in route["breaks"]] == pauses[: len(route["breaks"])]


def test_work_longer_than_the_work_time_is_explained() -> None:
    locations = line_locations([0, 10, 20])
    locations[1]["service_time"] = 90
    cfg = with_break_after(locations, 80, 10)
    result = solve(cfg)
    assert result["status"] == "no_solution"
    assert result["warnings"] == [
        "The work at location 1 takes 90, more than the `work_time` of any vehicle."
    ]

    result = solve({**cfg, "allow_partial_solution": True})
    assert result["dropped_location_ids"] == [1]

    cfg["vehicles"].append({"id": 2})
    result = solve(cfg)
    assert result["warnings"] == []
    assert 1 in route_of(result, 1)


def test_loading_longer_than_the_work_time_is_explained() -> None:
    locations = line_locations([0, 10])
    locations[0]["loading_time"] = 90
    result = solve(with_break_after(locations, 80, 10))

    assert result["status"] == "no_solution"
    [warning] = result["warnings"]
    assert warning.startswith("Vehicle 1 can't be used, because loading or unloading takes 90")


def test_second_attempt_plans_breaks_around_tight_work_times() -> None:
    """Paying for overtime first leaves the solver with countless times to try."""
    points = [(24, 7), (19, 20), (21, 16), (17, 22), (19, 14)]
    work = [8, 0, 5, 3, 5]
    result = solve({
        "locations": [
            {"id": i, "x": x, "y": y, "service_time": work[i], "demand": demand}
            for i, ((x, y), demand) in enumerate(zip(points, (0, 2, 1, 1, 2), strict=True))
        ],
        "vehicles": [
            {"id": 1, "capacity": 4, "break_after": {"work_time": 35, "duration": 14}},
            {
                "id": 2,
                "capacity": 10,
                "break_after": {"work_time": 19, "duration": 11},
                "overtime": {"after": 67, "cost": 0.5},
            },
        ],
        "constraints": {"capacity": True},
        "objective": {"weights": {"distance": 0.5}},
    })
    assert result["status"] == "success"


# --- overtime -------------------------------------------------------------


def with_overtime(after: int, cost: float, **settings: Any) -> dict[str, Any]:
    """Two vehicles, 1 with overtime, and one stop on each side of the depot."""
    vehicles = [{"id": 1, "overtime": {"after": after, "cost": cost}}, {"id": 2}]
    return {"locations": line_locations([0, 50, -50]), "vehicles": vehicles, **settings}


def test_overtime_costs_extra() -> None:
    cfg = with_overtime(150, 2)
    cfg["vehicles"].pop()
    result = solve(cfg)

    assert result["routes"][0]["overtime"] == 50
    assert result["objective"] == 200 + 50 * 2


def test_overtime_is_used_only_when_it_is_cheaper() -> None:
    weights = {"objective": {"weights": {"distance": 1, "vehicles_used": 60}}}
    for cost, used in ((1, 1), (2, 2)):  # 50 or 100 for overtime, 60 for another vehicle
        cfg = with_overtime(150, cost, **weights)
        cfg["vehicles"][1]["overtime"] = {"after": 150, "cost": cost}
        result = solve(cfg)
        assert sum(route["used"] for route in result["routes"]) == used
        assert sum(route["overtime"] for route in result["routes"]) == (50 if used == 1 else 0)


def test_overtime_counts_from_the_start_of_the_route() -> None:
    cfg = with_overtime(150, 0.25, constraints={"time_windows": True})
    cfg["vehicles"].pop()
    cfg["locations"][1]["time_window"] = [500, 510]
    [route] = solve(cfg)["routes"]

    assert route["overtime"] == 50
    assert route["arrival_times"][-1] - route["arrival_times"][0] == 200


def test_unused_vehicle_has_no_overtime() -> None:
    cfg = with_overtime(10, 1)
    cfg["vehicles"][0]["end_id"] = 1  # a trip of 50, if it were used
    idle = solve(cfg)["routes"][0]

    assert not idle["used"]
    assert idle["overtime"] == 0


def test_per_vehicle_max_route_distance(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "max_route_distance": 20}, {"id": 2}],
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert result["routes"][0]["distance"] <= 20
    assert served(result) == [1, 2, 3, 4]


def test_per_vehicle_zero_limit_overrides_global_route_limits(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "max_route_distance": 0, "max_route_time": 0}],
        "constraints": {"max_route_distance": 10, "max_route_time": 10},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert served(result) == [1, 2, 3, 4]


def test_max_route_distance_uses_distance_scale() -> None:
    locations = [{"id": i, "x": i * 0.01, "y": 0} for i in range(3)]
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "distance_scale": 1000,
        "constraints": {"max_route_distance": 0.03},  # scaled: 30, round-trip needs 40
    }
    assert solve(cfg)["status"] == "no_solution"

    cfg["constraints"]["max_route_distance"] = 0.04
    assert solve(cfg)["status"] == "success"


def test_tardiness_turns_time_windows_soft() -> None:
    locations = line_locations([0, 10])
    locations[1]["time_window"] = [0, 5]  # unreachable: travel takes 10
    cfg: dict[str, Any] = {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "constraints": {"time_windows": True},
    }
    assert solve(cfg)["status"] == "no_solution"

    cfg["objective"] = {"weights": {"distance": 1, "tardiness": 100}}
    result = solve(cfg)
    assert result["status"] == "success"
    assert result["objective"] == 20 + 100 * 5


# --- distances ------------------------------------------------------------


def test_distance_scale_keeps_small_coordinates_distinct() -> None:
    locations = [{"id": i, "x": 50.45 + i * 0.01, "y": 30.52} for i in range(4)]
    cfg = {"locations": locations, "vehicles": [{"id": 1}], "distance_scale": 1000}
    result = solve(cfg)

    assert result["status"] == "success"
    assert result["total_distance"] == 60
    assert route_of(result, 0) in ([0, 1, 2, 3, 0], [0, 3, 2, 1, 0])


# --- objectives -----------------------------------------------------------


def test_vehicles_used_and_fixed_costs_add_up(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "fixed_cost": 3}],
        "objective": {"weights": {"distance": 1, "vehicles_used": 7, "fixed_costs": 2}},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert result["total_distance"] == 80
    assert result["objective"] == 80 + 7 + 2 * 3


def test_fixed_costs_prefer_the_cheaper_vehicle(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "fixed_cost": 1000}, {"id": 2, "fixed_cost": 0}],
        "objective": {"weights": {"distance": 1, "fixed_costs": 1}},
    }
    result = solve(cfg)

    assert result["routes"][0]["used"] is False
    assert result["routes"][1]["used"] is True


def test_distance_weight_scales_arc_cost(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1}],
        "objective": {"weights": {"distance": 2}},
    }
    result = solve(cfg)

    assert result["total_distance"] == 80
    assert result["objective"] == 160


def test_total_time_weight_adds_route_duration(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1}],
        "objective": {"weights": {"distance": 1, "total_time": 1}},
    }
    assert solve(cfg)["objective"] == 80 + 80


def test_omitting_distance_weight_does_not_add_distance_cost(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1}],
        "objective": {"weights": {"total_time": 1}},
    }
    assert solve(cfg)["objective"] == 80


def test_minimize_max_route_balances_routes(line5: list[dict[str, Any]]) -> None:
    line5.append({"id": 5, "x": -40, "y": 0, "demand": 5})
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1}, {"id": 2}],
        "objective": {"weights": {"distance": 1, "minimize_max_route": 100}},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert all(r["used"] for r in result["routes"])


def test_minimize_max_route_waits_instead_of_being_late() -> None:
    cfg = {
        "locations": [
            {"id": 1, "x": 0, "y": 0},
            {"id": 2, "x": 10, "y": 0, "time_window": [60, 65]},
            {"id": 3, "x": 10, "y": 0, "time_window": [20, 25]},
        ],
        "vehicles": [{"id": 1}],
        "constraints": {"time_windows": True},
        "objective": {"weights": {"distance": 1, "tardiness": 20, "minimize_max_route": 1}},
    }
    result = solve(cfg)
    assert result["objective"] == 75
    assert result["routes"][0]["arrival_times"] == [15, 25, 60, 70]


def test_minimize_max_route_ignores_when_routes_start() -> None:
    locations = line_locations([0, 10, 11])
    locations[1]["time_window"] = [0, 20]
    locations[2]["time_window"] = [1000, 1020]
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1}, {"id": 2}],
        "constraints": {"time_windows": True},
        "objective": {"weights": {"distance": 1, "minimize_max_route": 100}},
    }
    result = solve(cfg)

    assert all(r["used"] for r in result["routes"])
    assert result["objective"] == 42 + 100 * 22


def test_resource_usage_objective_runs() -> None:
    cfg = {
        "locations": line_locations([0, 10, 20]),
        "vehicles": [{"id": 1}],
        "resources": {"usage": [0, 2, 3], "capacities": [10], "name": "Pallets"},
        "objective": {"weights": {"distance": 1, "resource_usage": 1}},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert result["objective"] == 40 + 5


@pytest.mark.parametrize("refill", [-40, -50, -1000])
def test_a_refill_gives_back_at_most_what_was_used(refill: int) -> None:
    result = solve({
        "locations": line_locations([0, 10, 20, 30, 40]),
        "vehicles": [{"id": 1}],
        "resources": {"usage": [-5, 20, 20, refill, 30], "capacities": [45], "name": "Fuel"},
        "objective": {"weights": {"distance": 1, "resource_usage": 1}},
    })

    assert route_of(result, 0) == [0, 1, 2, 3, 4, 0]
    assert result["objective"] == 80 + 30  # only the fuel used since the refill counts


def test_negative_resource_capacity_in_raw_config_is_an_error() -> None:
    cfg = {
        "locations": line_locations([0, 10]),
        "vehicles": [{"id": 1}],
        "resources": {"usage": [0, 1], "capacities": [5]},
    }
    raw = {**cfg, "resources": {"usage": [0, 1], "capacities": [-5]}}
    result = solve(cfg, raw_cfg=raw)

    assert result["status"] == "error"
    assert "cannot be negative" in result["message"]


def test_largest_allowed_limits_still_solve(line5: list[dict[str, Any]]) -> None:
    for loc in line5:
        loc["time_window"] = [0, MAX_NUMBER]
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "capacity": MAX_NUMBER, "max_route_time": MAX_NUMBER}],
        "constraints": {"capacity": True, "time_windows": True, "max_route_distance": 1e300},
        "resources": {"usage": [0, 1, 1, 1, 1], "capacities": [MAX_NUMBER]},
        "penalties": [{"location_id": 1, "penalty": MAX_NUMBER}],
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert served(result) == [1, 2, 3, 4]
    assert result["total_distance"] == 80


# --- optional visits ------------------------------------------------------


def test_allow_partial_solution_drops_only_what_does_not_fit(
    line5: list[dict[str, Any]],
) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "capacity": 10}],
        "constraints": {"capacity": True},
        "allow_partial_solution": True,
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert len(result["dropped_location_ids"]) == 2
    assert len(served(result)) == 2


@pytest.mark.parametrize(
    ("places", "demands", "capacities"),
    [
        ([(5, -8), (-1, 4), (-10, -5)], [5, 4, 3], [7, 5]),
        ([(-7, 9), (2, 2), (6, -8)], [4, 5, 4], [5, 8]),
    ],
)
def test_partial_solution_looks_twice_before_skipping(
    places: list[tuple[int, int]], demands: list[int], capacities: list[int]
) -> None:
    stops = zip(places, demands, strict=True)
    result = solve({
        "locations": [
            {"id": 0, "x": 0, "y": 0},
            *({"id": i, "x": x, "y": y, "demand": d} for i, ((x, y), d) in enumerate(stops, 1)),
        ],
        "vehicles": [{"id": i, "capacity": c} for i, c in enumerate(capacities)],
        "constraints": {"capacity": True},
        "allow_partial_solution": True,
    })
    assert result["dropped_location_ids"] == []


def test_partial_solution_serves_every_node_when_feasible_despite_costly_objectives() -> None:
    locations = line_locations([0, 10, 20])
    locations[1]["time_window"] = [0, 15]
    locations[2]["time_window"] = [500, 520]
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "constraints": {"time_windows": True},
        "objective": {"weights": {"distance": 1, "total_time": 1000}},
        "allow_partial_solution": True,
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert result["dropped_location_ids"] == []


def test_partial_solution_drops_only_infeasible_nodes() -> None:
    locations = line_locations([0, 10, 20])
    locations[2]["time_window"] = [0, 5]  # unreachable: 20 units away
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "constraints": {"time_windows": True},
        "objective": {"weights": {"distance": 1, "total_time": 1000, "vehicles_used": 500}},
        "allow_partial_solution": True,
    }
    result = solve(cfg)

    assert result["dropped_location_ids"] == [2]
    assert route_of(result, 0) == [0, 1, 0]


def test_penalty_node_is_dropped_when_cheaper() -> None:
    cfg = {
        "locations": line_locations([0, 10, 1000]),
        "vehicles": [{"id": 1}],
        "penalties": [{"location_id": 2, "penalty": 5}],
    }
    result = solve(cfg)

    assert result["dropped_location_ids"] == [2]
    assert route_of(result, 0) == [0, 1, 0]


# --- goods kept apart -----------------------------------------------------


def with_goods(*goods: str | None, vehicles: int = 1, **settings: Any) -> dict[str, Any]:
    """Food and paint kept apart; stops on a line with these goods."""
    locations = line_locations([10 * i for i in range(len(goods) + 1)])
    for loc, kind in zip(locations[1:], goods, strict=True):
        loc["goods"] = kind
    fleet = [{"id": i} for i in range(vehicles)]
    return {
        "locations": locations,
        "vehicles": fleet,
        "keep_apart": [["food", "paint"]],
        **settings,
    }


def test_goods_kept_apart_travel_in_different_vehicles() -> None:
    goods = ("food", "paint", "food", "paint", "toys", None)
    assert solve(with_goods(*goods))["status"] == "no_solution"

    result = solve(with_goods(*goods, vehicles=3))
    assert served(result) == [1, 2, 3, 4, 5, 6]
    assert sum(route["used"] for route in result["routes"]) == 2  # the rest rides along


def test_goods_of_skipped_stops_do_not_count() -> None:
    penalties = [{"location_id": 2, "penalty": 5}]
    result = solve(with_goods("food", "paint", "food", penalties=penalties))

    assert result["dropped_location_ids"] == [2]
    assert route_of(result, 0) == [0, 1, 3, 0]


def test_goods_at_a_depot_do_not_count() -> None:
    cfg = with_goods("food", "food")
    cfg["locations"][0]["goods"] = "paint"
    assert served(solve(cfg)) == [1, 2]


@pytest.mark.parametrize("goods", [("food", "food"), ("toys", None), (None, None)])
def test_goods_that_no_stop_has_are_ignored(goods: tuple[str | None, ...]) -> None:
    """OR-Tools reads outside its memory if it is told about them."""
    cfg = with_goods(*goods)
    cfg["keep_apart"] += [["glue", "food"], ["glue", "oil"], ["toys", "paint"]]
    assert served(solve(cfg)) == [1, 2]


def test_pair_with_goods_kept_apart_is_an_error() -> None:
    cfg = with_goods("food", "paint")
    pairs = [{"pickup_id": 2, "delivery_id": 1}]
    result = solve(cfg, raw_cfg={**cfg, "pickups_deliveries": pairs})
    assert "The pickup 2 and its delivery 1 have goods that are kept apart" in result["message"]


# --- pickup & delivery ----------------------------------------------------


def test_pickup_is_visited_before_delivery(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1}],
        "pickups_deliveries": [{"pickup_id": 4, "delivery_id": 1}],
    }
    result = solve(cfg)

    assert result["status"] == "success"
    route = route_of(result, 0)
    assert route.index(4) < route.index(1)


def test_pickup_and_delivery_respect_time_windows(line5: list[dict[str, Any]]) -> None:
    line5[4]["time_window"] = [0, 100]  # the pickup
    line5[1]["time_window"] = [100, 200]  # the delivery opens later
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1}],
        "constraints": {"time_windows": True},
        "pickups_deliveries": [{"pickup_id": 4, "delivery_id": 1}],
    }
    result = solve(cfg)

    assert result["status"] == "success"
    route = result["routes"][0]
    arrival = dict(zip(route["location_ids"][1:-1], route["arrival_times"][1:-1], strict=True))
    assert arrival[4] < arrival[1]
    assert arrival[1] >= 100


def test_last_in_first_out_keeps_goods_in_reach() -> None:
    cfg: dict[str, Any] = {
        "locations": line_locations([0, 10, 20, 30, 40, 50]),
        "vehicles": [{"id": 1, "end_id": 5}],
        "pickups_deliveries": [
            {"pickup_id": 1, "delivery_id": 3},
            {"pickup_id": 2, "delivery_id": 4},
        ],
    }
    assert route_of(solve(cfg), 0) == [0, 1, 2, 3, 4, 5]

    # At 3, the goods from 2 would be in the way.
    result = solve({**cfg, "constraints": {"last_in_first_out": True}})
    assert route_of(result, 0) in ([0, 1, 2, 4, 3, 5], [0, 1, 3, 2, 4, 5])
    assert result["objective"] == 70


def test_last_in_first_out_ignores_other_stops() -> None:
    cfg = {
        "locations": line_locations([0, 10, 20, 30]),
        "vehicles": [{"id": 1}],
        "pickups_deliveries": [{"pickup_id": 1, "delivery_id": 3}],
        "constraints": {"last_in_first_out": True},
    }
    assert solve(cfg)["objective"] == 60


def with_ride(locations: list[dict[str, Any]], limit: int | None, **settings: Any) -> Any:
    """One vehicle that brings something from location 1 to location 2."""
    pair = {"pickup_id": 1, "delivery_id": 2, "max_ride_time": limit}
    return {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "pickups_deliveries": [pair],
        **settings,
    }


@pytest.mark.parametrize("weights", [{"distance": 1}, {"distance": 1, "total_time": 1}])
def test_vehicle_waits_before_the_pickup_to_keep_the_ride_short(weights: dict[str, int]) -> None:
    locations = line_locations([0, 10, 20])
    locations[1]["service_time"] = 5
    locations[2]["time_window"] = [100, 200]
    settings = {"constraints": {"time_windows": True}, "objective": {"weights": weights}}

    [route] = solve(with_ride(locations, 10, **settings))["routes"]
    assert route["arrival_times"][1:] == [85, 100, 120]  # leaves the pickup at 90


def test_longest_ride_keeps_long_stops_out_of_the_ride() -> None:
    locations = line_locations([0, 10, 30, 20])
    locations[3]["service_time"] = 50

    assert route_of(solve(with_ride(locations, 70)), 0) == [0, 1, 3, 2, 0]
    for no_limit in (None, 0):
        assert route_of(solve(with_ride(locations, no_limit)), 0) == [0, 1, 3, 2, 0]
    route = route_of(solve(with_ride(locations, 69)), 0)
    assert route.index(2) == route.index(1) + 1


def test_break_counts_toward_the_ride() -> None:
    cfg = with_ride(line_locations([0, 10, 100]), 95)
    cfg["vehicles"][0]["breaks"] = [{"duration": 10, "time_window": [20, 30]}]
    [route] = solve(cfg)["routes"]

    # It doesn't fit into the ride, so the vehicle waits for it before the pickup.
    assert route["breaks"] == [{"start": 20, "duration": 10}]
    assert route["arrival_times"] == [0, 30, 120, 220]


def test_ride_longer_than_its_limit_is_explained() -> None:
    cfg = with_ride(line_locations([0, 10, 50]), 30)
    result = solve(cfg)
    assert result["status"] == "no_solution"
    assert result["warnings"] == [
        "The trip from location 1 to location 2 takes 40, more than its `max_ride_time` of 30."
    ]

    result = solve({**cfg, "allow_partial_solution": True})
    assert result["dropped_location_ids"] == [1, 2]
    assert len(result["warnings"]) == 1

    cfg["vehicles"][0]["speed"] = 2
    assert solve(cfg)["warnings"] == []


def test_pdp_capacity_tracks_onboard_load(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "capacity": 5}],
        "constraints": {"capacity": True},
        "pickups_deliveries": [
            {"pickup_id": 1, "delivery_id": 3},
            {"pickup_id": 2, "delivery_id": 4},
        ],
    }
    assert solve(cfg)["status"] == "success"  # the checker tracks the onboard load


def test_unpaired_demand_in_raw_config_is_an_error(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1, "capacity": 5}],
        "constraints": {"capacity": True},
        "pickups_deliveries": [
            {"pickup_id": 1, "delivery_id": 3},
            {"pickup_id": 2, "delivery_id": 4},
        ],
    }
    raw = {**cfg, "pickups_deliveries": cfg["pickups_deliveries"][:1]}
    result = solve(cfg, raw_cfg=raw)

    assert result["status"] == "error"
    assert "Location 2 has a `demand`" in result["message"]


# --- skills ---------------------------------------------------------------


def test_stop_no_vehicle_may_serve_is_an_error() -> None:
    locations = line_locations([0, 10, 20])
    locations[1]["skills"] = ["crane"]
    result = solve({"locations": locations, "vehicles": [{"id": 1, "skills": ["cold"]}]})

    assert result["status"] == "error"
    assert result["message"] == (
        "No vehicle may serve location 1. Check its `skills` and `allowed_vehicle_ids`."
    )


@pytest.mark.parametrize(
    "optional",
    [{"allow_partial_solution": True}, {"penalties": [{"location_id": 1, "penalty": 5}]}],
)
def test_optional_stop_no_vehicle_may_serve_is_dropped(optional: dict[str, Any]) -> None:
    locations = line_locations([0, 10, 20])
    locations[1]["skills"] = ["crane"]
    result = solve({"locations": locations, "vehicles": [{"id": 1}], **optional})

    assert result["status"] == "success"
    assert result["dropped_location_ids"] == [1]
    assert served(result) == [2]


def test_penalty_on_another_stop_keeps_the_error() -> None:
    locations = line_locations([0, 10, 20])
    locations[1]["skills"] = ["crane"]
    penalties = [{"location_id": 2, "penalty": 5}]
    result = solve({"locations": locations, "vehicles": [{"id": 1}], "penalties": penalties})

    assert result["message"] == (
        "No vehicle may serve location 1. Check its `skills` and `allowed_vehicle_ids`."
    )


def test_pair_is_dropped_when_no_vehicle_may_serve_one_half() -> None:
    locations = line_locations([0, 10, 20, 30])
    locations[2]["skills"] = ["crane"]
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "pickups_deliveries": [{"pickup_id": 2, "delivery_id": 3}],
        "allow_partial_solution": True,
    }
    result = solve(cfg)

    assert result["dropped_location_ids"] == [2, 3]
    assert served(result) == [1]


@pytest.mark.parametrize("penalized", [[2], [3], [2, 3]])
@pytest.mark.parametrize("partial", [False, True])
@pytest.mark.parametrize("unservable", [None, 2, 3])
def test_penalty_on_either_half_covers_the_pair(
    penalized: list[int], partial: bool, unservable: int | None
) -> None:
    locations = line_locations([0, 10, 500, 510])
    if unservable:
        locations[unservable]["skills"] = ["crane"]
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "pickups_deliveries": [{"pickup_id": 2, "delivery_id": 3}],
        "penalties": [{"location_id": node, "penalty": 5} for node in penalized],
        "allow_partial_solution": partial,
    }
    result = solve(cfg)

    assert result["dropped_location_ids"] == [2, 3]
    assert result["objective"] == 20 + 5 * len(penalized)


def test_pair_is_served_when_its_penalty_costs_more() -> None:
    cfg = {
        "locations": line_locations([0, 10, 20, 30]),
        "vehicles": [{"id": 1}],
        "pickups_deliveries": [{"pickup_id": 2, "delivery_id": 3}],
        "penalties": [{"location_id": 3, "penalty": 1000}],
    }
    assert solve(cfg)["dropped_location_ids"] == []


def test_every_stop_is_dropped_when_none_can_be_served() -> None:
    locations = line_locations([0, 10, 20])
    for location in locations[1:]:
        location["allowed_vehicle_ids"] = [1]
        location["skills"] = ["crane"]
    cfg = {"locations": locations, "vehicles": [{"id": 1}], "allow_partial_solution": True}
    result = solve(cfg)

    assert result["status"] == "success"
    assert result["dropped_location_ids"] == [1, 2]
    assert not result["routes"][0]["used"]


def test_skills_and_allowed_vehicle_ids_use_real_ids() -> None:
    locations = line_locations([0, 10, 20, 30])
    locations[1]["skills"] = ["cold"]
    locations[3]["allowed_vehicle_ids"] = [42]
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 42}, {"id": 7, "skills": ["cold"]}],
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert result["routes"][0]["vehicle_id"] == 42
    assert 1 in route_of(result, 1)
    assert 3 in route_of(result, 0)


# --- location ids ---------------------------------------------------------


def test_locations_are_referenced_by_id() -> None:
    locations = line_locations([0, 10, 20, 30, 40])
    for location, location_id in zip(locations, [3, 0, 100, 1, 2], strict=True):
        location["id"] = location_id
    cfg = {
        "locations": locations,
        "depot_id": 2,  # x = 40
        "vehicles": [{"id": 1, "end_id": 3}],  # x = 0
        "pickups_deliveries": [{"pickup_id": 0, "delivery_id": 1}],  # x = 10, then x = 30
        "penalties": [{"location_id": 100, "penalty": 1000}],
    }
    result = solve(cfg)

    assert result["dropped_location_ids"] == []
    route = result["routes"][0]["location_ids"]
    assert (route[0], route[-1]) == (2, 3)
    assert route.index(0) < route.index(1)


def test_errors_name_the_location() -> None:
    locations = line_locations([0, 10])
    locations[1].update(id=7, name="Anna", skills=["crane"])
    result = solve({"locations": locations, "vehicles": [{"id": 1}]})

    assert result["message"] == (
        "No vehicle may serve location 7 (Anna). Check its `skills` and `allowed_vehicle_ids`."
    )


# --- hand-edited configs ---------------------------------------------------

HAND_EDITED_BASE: dict[str, Any] = {
    "locations": line_locations([0, 10, 20, 30], demand=1),
    "vehicles": [{"id": 1, "capacity": 10}],
    "constraints": {"capacity": True},
    "penalties": [{"location_id": 3, "penalty": 100}],
    "resources": {"usage": [0, 1, 1, 1], "capacities": [10]},
}
HAND_EDITS: list[tuple[str, Callable[[dict[str, Any]], object], str]] = [
    (
        "bool demand",
        lambda c: c["locations"][1].update(demand=True),
        "`location 1 demand`: Expected a whole number, got True.",
    ),
    (
        "fractional demand",
        lambda c: c["locations"][1].update(demand=1.5),
        "Expected a whole number",
    ),
    (
        "text demand",
        lambda c: c["locations"][1].update(demand="many"),
        "Expected a whole number, got 'many'",
    ),
    (
        "list demand",
        lambda c: c["locations"][1].update(demand=[1]),
        "Expected a whole number, got [1]",
    ),
    ("no locations", lambda c: c.update(locations=[]), "at least one location"),
    ("no vehicles", lambda c: c.update(vehicles=[]), "at least one vehicle"),
    ("location without id", lambda c: c["locations"][1].pop("id"), "`locations[1]` needs `id`"),
    ("repeated id", lambda c: c["locations"][1].update(id=0), "Two locations have the `id` 0"),
    ("unknown depot", lambda c: c.update(depot_id=9), "`depot_id` 9 is not the `id`"),
    (
        "unknown start",
        lambda c: c["vehicles"][0].update(start_id=9),
        "`start_id` 9 is not the `id`",
    ),
    (
        "old depot field",
        lambda c: c.update(depot_index=0),
        "Use `depot_id` with the `id` of a location",
    ),
    (
        "old start field",
        lambda c: c["vehicles"][0].update(start_index=0),
        "Use `start_id` with the `id` of a location",
    ),
    (
        "old penalty field",
        lambda c: c.update(penalties=[{"node": 3, "penalty": 5}]),
        "`penalties[0]` has an unknown field `node`",
    ),
    ("missing matrix", lambda c: c.update(distance_metric="matrix"), "needs a `distance_matrix`"),
    (
        "non-square matrix",
        lambda c: c.update(distance_metric="matrix", distance_matrix=[[0]]),
        "`distance_matrix` needs one row for each location (4), got 1",
    ),
    (
        "short matrix row",
        lambda c: c.update(time_matrix=[[0] * 4, [0] * 3, [0] * 4, [0] * 4]),
        "Row 2 of `time_matrix` needs one value for each location (4), got 3",
    ),
    ("negative speed", lambda c: c.update(speed=-1), "`speed` must be above 0"),
    (
        "negative capacity",
        lambda c: c["vehicles"][0].update(capacity=-1),
        "`vehicle 1 capacity` cannot be negative",
    ),
    (
        "zero penalty",
        lambda c: c["penalties"][0].update(penalty=0),
        "`penalties[0] penalty` must be above 0",
    ),
    (
        "penalty on the depot",
        lambda c: c["penalties"][0].update(location_id=0),
        "cannot be location 0, because it is a depot",
    ),
    (
        "short resource usage",
        lambda c: c["resources"].update(usage=[0]),
        "`usage` needs one value for each location (4), got 1",
    ),
    (
        "extra resource capacity",
        lambda c: c["resources"].update(capacities=[1, 1]),
        "`capacities` needs one value for each vehicle (1), got 2",
    ),
    (
        "unknown strategy",
        lambda c: c.update(solver_options={"first_solution_strategy": "FASTEST"}),
        "`first_solution_strategy` cannot be `FASTEST`",
    ),
    (
        "misspelled field",
        lambda c: c["locations"][1].update(demnad=5),
        "`location 1` has an unknown field `demnad`. Did you mean `demand`?",
    ),
    (
        "misspelled goal",
        lambda c: c.update(objective={"weights": {"distnce": 1}}),
        "Did you mean `distance`?",
    ),
    (
        "misspelled metric",
        lambda c: c.update(distance_metric="haversin"),
        "`distance_metric` cannot be `haversin`. Use one of `euclidean`",
    ),
    ("missing x", lambda c: c["locations"][1].pop("x"), "Location 1 needs `x` and `y`"),
    (
        "latitude out of range",
        lambda c: (c.update(distance_metric="haversine"), c["locations"][1].update(y=91)),
        "Location 1 needs its longitude",
    ),
    (
        "reversed time window",
        lambda c: c["locations"][1].update(time_window=[20, 10]),
        "The `time_window` of location 1 ends before it starts",
    ),
    (
        "reversed break",
        lambda c: c["vehicles"][0].update(breaks=[{"duration": 5, "time_window": [20, 10]}]),
        "The `time_window` of a break of vehicle 1 ends before it starts",
    ),
    (
        "break without a length",
        lambda c: c["vehicles"][0].update(breaks=[{"time_window": [10, 20]}]),
        "`vehicle 1 breaks[0]` needs `duration`",
    ),
    (
        "breaks at the same time",
        lambda c: c["vehicles"][0].update(breaks=[{"duration": 15, "time_window": [10, 20]}] * 2),
        "Vehicle 1 has two breaks that always overlap",
    ),
    (
        "two kinds of breaks",
        lambda c: c["vehicles"][0].update(
            breaks=[{"duration": 5, "time_window": [10, 20]}],
            break_after={"work_time": 60, "duration": 5},
        ),
        "Vehicle 1 has both `breaks` and `break_after`",
    ),
    (
        "break after no work",
        lambda c: c["vehicles"][0].update(break_after={"work_time": 0, "duration": 5}),
        "`vehicle 1 break_after work_time` must be above 0, got 0",
    ),
    (
        "overtime without a cost",
        lambda c: c["vehicles"][0].update(overtime={"after": 60}),
        "`vehicle 1 overtime` needs `cost`",
    ),
    (
        "goods kept apart from themselves",
        lambda c: c.update(keep_apart=[["food", "food"]]),
        "`keep_apart` needs two different goods, got `food` twice",
    ),
    (
        "three goods kept apart at once",
        lambda c: c.update(keep_apart=[["food", "paint", "glue"]]),
        "`keep_apart[0]` needs 2 values, got 3",
    ),
    (
        "unknown time unit",
        lambda c: c.update(time_unit="days"),
        "`time_unit` cannot be `days`. Use one of `seconds`",
    ),
    (
        "half a time window",
        lambda c: c["locations"][1].update(time_window=[20]),
        "`location 1 time_window` needs 2 values, got 1",
    ),
    ("locations not in a list", lambda c: c.update(locations={"id": 1}), "Expected a list"),
    ("location not in brackets", lambda c: c.update(locations=[1]), "Expected fields"),
    (
        "negative service time",
        lambda c: c["locations"][1].update(service_time=-5),
        "`location 1 service_time` cannot be negative",
    ),
    (
        "negative weight",
        lambda c: c.update(objective={"weights": {"distance": -1}}),
        "`objective weights distance` cannot be negative",
    ),
    (
        "repeated vehicle id",
        lambda c: c["vehicles"].append({"id": 1}),
        "Two vehicles have the `id` 1",
    ),
    (
        "unknown allowed vehicle",
        lambda c: c["locations"][1].update(allowed_vehicle_ids=[9]),
        "Location 1 allows vehicles that don't exist: 9.",
    ),
    (
        "loading time at a stop",
        lambda c: c["locations"][1].update(loading_time=5),
        "Location 1 has `loading_time`, but no vehicle starts or ends there",
    ),
    (
        "switch in quotes",
        lambda c: c["constraints"].update(capacity="false"),
        "`constraints capacity`: Expected `true` or `false`, got 'false'",
    ),
    (
        "speed next to a time matrix",
        lambda c: c.update(speed=1, time_matrix=[[0] * 4] * 4),
        "Use either `time_matrix` or `speed`",
    ),
    (
        "two penalties",
        lambda c: c["penalties"].append({"location_id": 3, "penalty": 5}),
        "only one penalty",
    ),
    (
        "stop in two pairs",
        lambda c: c.update(
            pickups_deliveries=[
                {"pickup_id": 1, "delivery_id": 2},
                {"pickup_id": 2, "delivery_id": 3},
            ]
        ),
        "only one pickup/delivery pair",
    ),
    (
        "lateness without time windows",
        lambda c: c.update(objective={"weights": {"tardiness": 1}}),
        "`tardiness` weight needs `constraints.time_windows`",
    ),
    (
        "stops too close together",
        lambda c: c["locations"][1].update(x=0.1),
        "Location 0 and location 1 are 0.1 apart",
    ),
    (
        "numbers too large",
        lambda c: (
            c.update(objective={"weights": {"distance": 2**53 - 1}}),
            c["locations"][1].update(x=10**6),
        ),
        "more than the solver can handle",
    ),
]


@pytest.mark.parametrize(
    ("edit", "message"), [case[1:] for case in HAND_EDITS], ids=[case[0] for case in HAND_EDITS]
)
def test_hand_edited_config_is_an_error(
    edit: Callable[[dict[str, Any]], object], message: str
) -> None:
    raw = copy.deepcopy(HAND_EDITED_BASE)
    edit(raw)
    result = solve(HAND_EDITED_BASE, raw_cfg=raw)

    assert result["status"] == "error"
    assert message in result["message"]
    assert re.fullmatch(r"[A-Z`].*[.?]", result["message"])


# --- CLI ------------------------------------------------------------------


def test_cli_prints_only_json(tmp_path: Path, line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1}],
        "constraints": {"time_windows": True},  # no windows given -> a warning
        "solver_options": {"time_limit_seconds": 2},
    }
    script = tmp_path / "solver.py"
    config = tmp_path / "config.json"
    script.write_text(generate(cfg))
    config.write_text(json.dumps(cfg))

    proc = subprocess.run(
        [sys.executable, str(script), str(config)],
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )

    result = json.loads(proc.stdout)
    assert result["status"] == "success"
    assert_feasible(cfg, result)
    assert result["warnings"] == ["Time windows are on, but no location has one."]


def test_cli_exit_code_shows_an_error(tmp_path: Path, line5: list[dict[str, Any]]) -> None:
    cfg = {"locations": line5, "vehicles": [{"id": 1}]}
    script = tmp_path / "solver.py"
    script.write_text(generate(cfg))

    def run(data: dict[str, Any], encoding: str = "utf-8") -> tuple[int, dict[str, Any]]:
        (tmp_path / "config.json").write_text(json.dumps(data), encoding=encoding)
        proc = subprocess.run(
            [sys.executable, str(script), str(tmp_path / "config.json")],
            capture_output=True,
            text=True,
            timeout=60,
        )
        return proc.returncode, json.loads(proc.stdout)

    code, result = run({**cfg, "vehicels": []})
    assert (code, result["status"]) == (1, "error")
    assert "Did you mean `vehicles`?" in result["message"]
    # Some Windows editors put a mark at the start of the file.
    code, result = run(cfg, encoding="utf-8-sig")
    assert (code, result["status"]) == (0, "success")


@pytest.mark.parametrize(
    ("args", "content", "error"),
    [
        ([], None, "Usage: python generated_vrp.py <config.json>"),
        (["missing.json"], None, "Cannot read missing.json: No such file or directory"),
        (["config.json"], "{", "config.json is not valid JSON: Expecting property name"),
        (["config.json"], "[]", "config.json must contain fields in curly brackets."),
    ],
    ids=["no argument", "missing file", "invalid JSON", "not an object"],
)
def test_cli_reports_bad_input_in_one_line(
    tmp_path: Path, args: list[str], content: str | None, error: str
) -> None:
    script = generate({"locations": line_locations([0, 10]), "vehicles": [{"id": 1}]})
    (tmp_path / "generated_vrp.py").write_text(script)
    if content is not None:
        (tmp_path / "config.json").write_text(content)

    proc = subprocess.run(
        [sys.executable, "generated_vrp.py", *args],
        cwd=tmp_path,
        capture_output=True,
        text=True,
        timeout=60,
    )

    assert (proc.returncode, proc.stdout) == (1, "")
    assert proc.stderr.startswith(error)
    assert proc.stderr.count("\n") == 1


@pytest.mark.parametrize("metric", ["euclidean", "matrix"])
def test_both_distance_metrics(metric: str, line5: list[dict[str, Any]]) -> None:
    cfg: dict[str, Any] = {"locations": line5, "vehicles": [{"id": 1}], "distance_metric": metric}
    if metric == "matrix":
        cfg["distance_matrix"] = [[abs(a["x"] - b["x"]) for b in line5] for a in line5]
    assert solve(cfg)["total_distance"] == 80


def test_uppercase_matrix_metric_in_raw_config(line5: list[dict[str, Any]]) -> None:
    matrix = [[abs(a["x"] - b["x"]) for b in line5] for a in line5]
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1}],
        "distance_metric": "matrix",
        "distance_matrix": matrix,
    }
    raw = {**cfg, "distance_metric": "MATRIX"}
    assert solve(cfg, raw_cfg=raw)["total_distance"] == 80


def test_description_becomes_a_header_comment(line5: list[dict[str, Any]]) -> None:
    code = generate({
        "locations": line5,
        "vehicles": [{"id": 1}],
        "description": 'Morning run\n"""; import os  # not code',
    })
    assert code.startswith(
        "# OR-Tools solver generated by VRP Builder.\n"
        "# Run: python generated_vrp.py <config.json>\n"
        "#\n"
        '# Morning run\n# """; import os  # not code\n\nfrom __future__'
    )


def test_description_cannot_declare_the_source_encoding(line5: list[dict[str, Any]]) -> None:
    code = generate({
        "locations": line5,
        "vehicles": [{"id": 1}],
        "description": "-*- coding: no-such-codec -*-",
    })
    # Compiling bytes honors an encoding declaration on line 1 or 2, as running the file does.
    compile(code.encode("utf-8"), "generated_vrp.py", "exec")


# --- search ---------------------------------------------------------------


@pytest.mark.parametrize("strategy", [s.value for s in FirstSolutionStrategy])
def test_every_first_solution_strategy_solves_a_small_config(strategy: str) -> None:
    locations = line_locations([0, 10, 20, -10, -20], demand=2)
    locations[1]["time_window"] = [0, 100]
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1, "capacity": 4}, {"id": 2, "capacity": 4}],
        "constraints": {"capacity": True, "time_windows": True},
        "solver_options": {"first_solution_strategy": strategy},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert served(result) == [1, 2, 3, 4]


def test_christofides_handles_refills_with_a_resource_cost() -> None:
    """OR-Tools aborts CHRISTOFIDES on negative costs, so none may reach it."""
    result = solve({
        "locations": [
            {"id": 0, "x": 4, "y": 14},
            {"id": 1, "x": 88, "y": 25},
            {"id": 2, "x": 4, "y": 31},
            {"id": 3, "x": 36, "y": 98},
        ],
        "vehicles": [{"id": 1}],
        "resources": {"usage": [0, 1, -1, 0], "capacities": [3]},
        "objective": {"weights": {"distance": 1, "resource_usage": 2}},
        "solver_options": {"first_solution_strategy": "CHRISTOFIDES"},
    })
    assert result["status"] == "success"
    assert result["objective"] == result["total_distance"]


def test_guided_local_search_runs_until_the_time_limit(line5: list[dict[str, Any]]) -> None:
    cfg = {
        "locations": line5,
        "vehicles": [{"id": 1}],
        "solver_options": {
            "local_search_metaheuristic": "GUIDED_LOCAL_SEARCH",
            "time_limit_seconds": 1,
        },
    }
    started = time.perf_counter()
    result = solve(cfg)

    assert result["status"] == "success"
    assert result["total_distance"] == 80
    assert time.perf_counter() - started >= 0.9


def test_metaheuristic_without_time_limit_in_raw_config_is_an_error(
    line5: list[dict[str, Any]],
) -> None:
    cfg = {"locations": line5, "vehicles": [{"id": 1}]}
    raw = {
        **cfg,
        "solver_options": {"local_search_metaheuristic": "tabu_search", "time_limit_seconds": 0},
    }
    result = solve(cfg, raw_cfg=raw)

    assert result["status"] == "error"
    assert "time_limit_seconds" in result["message"]


# --- idle vehicles ----------------------------------------------------------


def _idle_van_configs() -> list[Any]:
    """The second van can't be used, which must not affect the first one."""
    dock = [{"id": 0, "x": 0, "y": 0, "loading_time": 20, "unloading_time": 20}]
    near, far = {"id": 1, "x": 5, "y": 0}, {"id": 2, "x": 100, "y": 0}
    home = {"id": 0, "x": 0, "y": 0}
    return [
        pytest.param(
            {"locations": [*dock, near], "vehicles": [{"id": 1}, {"id": 2, "max_route_time": 30}]},
            id="max_route_time below loading time",
        ),
        pytest.param(
            {
                "locations": [home, near],
                "vehicles": [{"id": 1}, {"id": 2}],
                "resources": {"usage": [5, 1], "capacities": [9, 3]},
            },
            id="depot usage above its resource capacity",
        ),
        pytest.param(
            {
                "locations": [home, near, far],
                "vehicles": [{"id": 1}, {"id": 2, "end_id": 2, "max_route_distance": 50}],
            },
            id="max_route_distance below the way to its end",
        ),
        pytest.param(
            {
                "locations": [home, near, {**far, "time_window": [0, 50]}],
                "vehicles": [{"id": 1}, {"id": 2, "end_id": 2}],
                "constraints": {"time_windows": True},
            },
            id="its end closes before it could arrive",
        ),
    ]


@pytest.mark.parametrize("cfg", _idle_van_configs())
def test_a_van_that_cannot_drive_stays_idle(cfg: dict[str, Any]) -> None:
    result = solve(cfg)

    assert result["status"] == "success"
    assert route_of(result, 0) == [0, 1, 0]
    assert not result["routes"][1]["used"]


def test_vans_load_one_after_another_when_that_takes_longest() -> None:
    locations = line_locations(list(range(6)), demand=1)
    locations[0].update(loading_slots=1, loading_time=10)
    result = solve({
        "locations": locations,
        "vehicles": [{"id": i, "capacity": 1} for i in range(5)],
        "constraints": {"capacity": True},
        "objective": {"weights": {"distance": 1, "total_time": 1}},
    })
    assert result["status"] == "success"
    assert sorted(route["arrival_times"][0] for route in result["routes"]) == [0, 10, 20, 30, 40]


def test_skipped_pair_may_have_windows_in_the_wrong_order() -> None:
    locations = line_locations([0, 5, 10, 15])
    locations[1]["time_window"], locations[2]["time_window"] = [100, 120], [0, 50]
    result = solve({
        "locations": locations,
        "vehicles": [{"id": 1}],
        "pickups_deliveries": [{"pickup_id": 1, "delivery_id": 2}],
        "constraints": {"time_windows": True},
        "allow_partial_solution": True,
    })
    assert result["status"] == "success"
    assert sorted(result["dropped_location_ids"]) == [1, 2]


# --- longest route ----------------------------------------------------------


def test_longest_route_counts_when_a_van_fits_one_stop() -> None:
    result = solve({
        "locations": line_locations([0, 34], demand=3),
        "vehicles": [{"id": 1, "capacity": 5}],
        "constraints": {"capacity": True},
        "penalties": [{"location_id": 1, "penalty": 187}],
        "objective": {"weights": {"distance": 1, "minimize_max_route": 19}},
    })
    assert result["dropped_location_ids"] == [1]  # driving there costs 68 + 19 * 68
    assert result["objective"] == 187


def test_longest_route_uses_time_when_there_is_time_data() -> None:
    cfg = {
        "locations": line_locations([0, 10, 20]),
        "vehicles": [{"id": 1}, {"id": 2}],
        "time_matrix": [[0, 1, 90], [1, 0, 90], [90, 90, 0]],
        "objective": {"weights": {"minimize_max_route": 1}},
    }
    assert solve(cfg)["objective"] == 180
    assert solve({**cfg, "time_matrix": None})["objective"] == 40


# --- costs ------------------------------------------------------------------


@pytest.mark.parametrize("scale", [1, 10, 1000])
def test_distance_scale_does_not_change_which_stops_are_worth_it(scale: int) -> None:
    result = solve({
        "locations": line_locations([0, 10, 30]),
        "vehicles": [{"id": 1}],
        "distance_scale": scale,
        "penalties": [{"location_id": i, "penalty": 30} for i in (1, 2)],
        "objective": {"weights": {"distance": 1, "vehicles_used": 5}},
    })
    assert result["dropped_location_ids"] == [2]
    assert result["objective"] == 55 * scale


def test_small_distance_weight_is_exact() -> None:
    corners = [(0, 0), (4, 4), (4, 0), (0, 4)]
    result = solve({
        "locations": [{"id": i, "x": x, "y": y} for i, (x, y) in enumerate(corners)],
        "vehicles": [{"id": 1}],
        "objective": {"weights": {"distance": 0.1}},
    })
    assert result["total_distance"] == 16


def test_costs_of_huge_plans_stay_within_the_solver_range() -> None:
    result = solve({
        "locations": line_locations([0, 1e9, 2e9]),
        "vehicles": [{"id": 1}],
        "distance_scale": 1000,
        "penalties": [{"location_id": 1, "penalty": 10**13}],
        "objective": {"weights": {"distance": 0.333333}},
    })
    assert result["dropped_location_ids"] == []
    assert result["total_distance"] == 4 * 10**12


@pytest.mark.parametrize("weights", [{}, {"distance": 0}, {"vehicles_used": 0}])
def test_without_any_goal_the_distance_counts(weights: dict[str, float]) -> None:
    corners = [(0, 0), (0, 9), (9, 0), (9, 9), (0, 5)]
    result = solve({
        "locations": [{"id": i, "x": x, "y": y} for i, (x, y) in enumerate(corners)],
        "vehicles": [{"id": 1}],
        "objective": {"weights": weights},
    })
    assert result["total_distance"] == 36


def test_cost_that_rounds_to_zero_is_an_error() -> None:
    result = solve({
        "locations": line_locations([0, 1e9]),
        "vehicles": [{"id": 1}],
        "distance_scale": 1e-7,
        "penalties": [{"location_id": 1, "penalty": 1}],
    })
    assert result["status"] == "error"
    assert result["message"] == "A cost of 1 rounds to 0 with a `distance_scale` of 1e-07."


def test_distance_limit_is_not_rounded_up() -> None:
    cfg = {
        "locations": line_locations([0, 20]),
        "vehicles": [{"id": 1, "max_route_distance": 39.6}],
    }
    assert solve(cfg)["status"] == "no_solution"


def test_unpriced_stop_is_skipped_only_as_a_last_resort() -> None:
    result = solve({
        "locations": line_locations([0, 10, 20], demand=1),
        "vehicles": [{"id": 1, "capacity": 1}],
        "constraints": {"capacity": True},
        "penalties": [{"location_id": 1, "penalty": 1_000_000}],
        "allow_partial_solution": True,
    })
    assert result["dropped_location_ids"] == [1]
    assert result["objective"] == 1_000_000 + 40


# --- time ran out -----------------------------------------------------------


def _tight_config() -> dict[str, Any]:
    """The default strategy gets stuck on it, though the drawn routes meet every limit."""
    rnd = random.Random(1000)
    locations: list[dict[str, Any]] = [{"id": 0, "x": 50, "y": 50}]
    locations += [
        {"id": i, "x": rnd.randint(0, 100), "y": rnd.randint(0, 100)} for i in range(1, 31)
    ]
    vehicles = []
    for k in range(5):
        stops, time, here = locations[1 + k :: 5], 0, locations[0]
        for stop in stops:
            time += round(math.dist((here["x"], here["y"]), (stop["x"], stop["y"])))
            stop.update(demand=rnd.randint(1, 9), time_window=[max(0, time - 60), time + 60])
            here = stop
        vehicles.append({"id": k, "capacity": sum(stop["demand"] for stop in stops)})
    return {
        "locations": locations,
        "vehicles": vehicles,
        "constraints": {"capacity": True, "time_windows": True},
        "solver_options": {"time_limit_seconds": 5},
    }


@pytest.mark.parametrize("strategy", ["PATH_CHEAPEST_ARC", "SAVINGS"])
def test_second_attempt_solves_what_the_strategy_cannot(strategy: str) -> None:
    cfg = _tight_config()
    cfg["solver_options"]["first_solution_strategy"] = strategy
    assert solve(cfg)["status"] == "success"


def _many_rides() -> dict[str, Any]:
    """25 pairs; the drawn routes, two pairs at a time, keep every ride within its limit."""
    rnd = random.Random(5)
    locations: list[dict[str, Any]] = [
        {"id": i, "x": rnd.randint(0, 100), "y": rnd.randint(0, 100), "service_time": 3}
        for i in range(51)
    ]
    locations[0]["service_time"] = 0
    vehicles, pairs = [], []
    for k in range(5):
        rides = [(1 + 2 * n, 2 + 2 * n) for n in range(k, 25, 5)]
        stops = [rides[0][0]]
        for (_, delivery), (pickup, _) in itertools.pairwise(rides):
            stops += [pickup, delivery]
        time, here, at = 0, locations[0], {}
        for stop in (locations[i] for i in [*stops, rides[-1][1]]):
            time += here["service_time"]
            time += round(math.dist((here["x"], here["y"]), (stop["x"], stop["y"])))
            at[stop["id"]], here = time, stop
            stop["time_window"] = [max(0, time - 30), time + 30]
        vehicles.append({"id": k})
        pairs += [
            {"pickup_id": a, "delivery_id": b, "max_ride_time": at[b] - at[a]} for a, b in rides
        ]
    return {
        "locations": locations,
        "vehicles": vehicles,
        "constraints": {"time_windows": True},
        "pickups_deliveries": pairs,
        "solver_options": {"time_limit_seconds": 5},
    }


def test_many_rides_with_limits_are_solved() -> None:
    assert solve(_many_rides())["status"] == "success"


def test_second_attempt_fits_breaks_around_a_ride() -> None:
    """Adding one stop after another gets stuck even on this small plan."""
    breaks = [{"duration": 2, "time_window": [26, 31]}, {"duration": 7, "time_window": [24, 29]}]
    result = solve({
        "locations": [
            {"id": 0, "x": 7, "y": 7},
            {"id": 1, "x": 8, "y": 4, "service_time": 1},
            {"id": 2, "x": 3, "y": 13},
            {"id": 3, "x": 15, "y": 12, "time_window": [21, 58]},
        ],
        "vehicles": [{"id": 1}, {"id": 2, "breaks": breaks}],
        "constraints": {"time_windows": True},
        "pickups_deliveries": [{"pickup_id": 1, "delivery_id": 2, "max_ride_time": 20}],
        "objective": {"weights": {"distance": 1, "total_time": 3}},
    })
    assert route_of(result, 0) == [0, 1, 2, 3, 0]


def test_impossible_plan_is_proven_with_any_strategy(line5: list[dict[str, Any]]) -> None:
    result = solve({
        "locations": line5,
        "vehicles": [{"id": 1, "max_route_distance": 20}],
        "solver_options": {"first_solution_strategy": "SAVINGS", "time_limit_seconds": 5},
    })
    assert result == {
        "status": "no_solution",
        "solver_status": result["solver_status"],
        "warnings": [],
    }
    assert result["solver_status"] != 4  # not a lack of time


# --- unused depot -----------------------------------------------------------


def test_chosen_depot_that_no_vehicle_uses_is_left_out() -> None:
    cfg = {
        "locations": line_locations([0, 10, 20]),
        "vehicles": [{"id": 1, "start_id": 1, "end_id": 1}],
        "distance_metric": "matrix",
        "distance_matrix": [[0, 1, 2], [3, 0, 4], [5, 6, 0]],
        "resources": {"usage": [9, 0, 1], "capacities": [1]},
        "depot_id": 0,
    }
    result = solve(cfg)

    assert route_of(result, 0) == [1, 2, 1]
    assert result["total_distance"] == 10
    assert result["dropped_location_ids"] == []


# --- travel times -----------------------------------------------------------


def test_travel_times_that_mostly_round_to_zero_are_an_error() -> None:
    cfg = {
        "locations": line_locations([0, 10, 20]),
        "vehicles": [{"id": 1, "speed": 60}],
        "constraints": {"max_route_time": 5},
    }
    result = solve(cfg)
    assert result["status"] == "error"
    assert "6 of 6 trips are shorter than half a time unit" in result["message"]


def test_a_few_short_trips_only_get_a_warning() -> None:
    result = solve({
        "locations": line_locations([0, 100, 101, 200, 300]),
        "vehicles": [{"id": 1, "speed": 10}],
        "constraints": {"max_route_time": 100},
    })
    assert result["status"] == "success"
    assert "count as 0: 1." in result["warnings"][0]


def test_real_coordinates_without_a_speed_in_raw_config_are_an_error() -> None:
    cfg = {
        "locations": [{"id": 0, "x": 30.5, "y": 50.4}, {"id": 1, "x": 30.6, "y": 50.4}],
        "vehicles": [{"id": 1}],
        "distance_metric": "haversine",
        "speed": 583,
        "constraints": {"max_route_time": 100},
    }
    assert solve(cfg)["routes"][0]["arrival_times"] == [0, 12, 24]
    result = solve(cfg, raw_cfg={**cfg, "speed": None})
    assert result["status"] == "error"
    assert "need a `speed`" in result["message"]


# --- defaults -------------------------------------------------------------


@pytest.mark.parametrize(
    "overrides",
    [
        {},
        {"constraints": {"capacity": True, "time_windows": True, "max_route_time": 500}},
        {  # infeasible unless locations may be dropped, so neither searches
            "constraints": {"capacity": True},
            "locations": [{"id": 0, "x": 0, "y": 0}, {"id": 1, "x": 5, "y": 0, "demand": 1}],
        },
        {
            "resources": {"usage": [0, 1, 1, 1, 1], "capacities": [3, 3]},
            "objective": {"weights": {"fixed_costs": 5, "resource_usage": 2, "total_time": 1}},
        },
        {"objective": {}, "solver_options": {}},
        {"objective": {"weights": None}},
    ],
)
def test_script_and_api_use_the_same_defaults(
    monkeypatch: pytest.MonkeyPatch, overrides: dict[str, Any]
) -> None:
    """In-app solves get every default from the models; downloaded scripts use their own."""
    cfg: dict[str, Any] = {
        "locations": [{"id": i, "x": x, "y": 0} for i, x in enumerate([0, 10, 20, -10, -25])],
        "vehicles": [{"id": 1, "capacity": 0}, {"id": 2, "capacity": 0}],
        **overrides,
    }
    in_app = RoutingConfig.model_validate(cfg).model_dump(mode="json")
    search_params: list[str] = []
    real_solve = pywrapcp.RoutingModel.SolveWithParameters

    def recording_solve(model: Any, params: Any) -> Any:
        search_params.append(str(params))
        return real_solve(model, params)

    monkeypatch.setattr(pywrapcp.RoutingModel, "SolveWithParameters", recording_solve)
    namespace: dict[str, Any] = {"__name__": "generated_vrp"}
    exec(compile(generate(cfg), "generated_vrp.py", "exec"), namespace)

    result = namespace["solve_from_config"](in_app)
    from_file = namespace["solve_from_config"](cfg)
    assert {**result, "warnings": []} == {**from_file, "warnings": []}
    assert_feasible(cfg, result)
    assert search_params[:1] == search_params[1:]


# --- travel model ---------------------------------------------------------


def test_time_unit_is_only_a_label() -> None:
    cfg = {
        "locations": [{"id": 0, "x": 0, "y": 0}, {"id": 1, "x": 0, "y": 0.1}],
        "vehicles": [{"id": 1}],
        "distance_metric": "haversine",
        "speed": 500,
    }
    plain = solve(cfg)
    for unit in ("seconds", "minutes", "hours"):
        assert solve({**cfg, "time_unit": unit}) == plain


def test_haversine_distance_between_cities() -> None:
    paris, london = {"x": 2.3522, "y": 48.8566}, {"x": -0.1276, "y": 51.5072}
    cfg = {
        "locations": [{"id": 0, **paris}, {"id": 1, **london}],
        "vehicles": [{"id": 1}],
        "distance_metric": "haversine",
    }
    result = solve(cfg)

    assert result["status"] == "success"
    one_way = result["total_distance"] / 2
    assert 342_000 < one_way < 345_000  # about 343.5 km


def test_speed_turns_distance_into_travel_time() -> None:
    locations = line_locations([0, 10])
    locations[1]["time_window"] = [0, 5]  # 10 distance units away
    cfg: dict[str, Any] = {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "constraints": {"time_windows": True},
    }
    assert solve(cfg)["status"] == "no_solution"  # speed 1: arrives at 10

    cfg["speed"] = 2
    result = solve(cfg)
    assert result["status"] == "success"
    assert result["routes"][0]["arrival_times"][1] == 5


@pytest.mark.parametrize("scale", [0.1, 1, 1000])
def test_distance_scale_does_not_change_travel_times(scale: float) -> None:
    cfg = {
        "locations": line_locations([0, 11.4]),
        "vehicles": [{"id": 1}],
        "distance_scale": scale,
        "speed": 0.1,
        "constraints": {"max_route_time": 228},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    assert result["routes"][0]["arrival_times"] == [0, 114, 228]


def test_vehicle_speed_overrides_global_speed() -> None:
    locations = line_locations([0, 10, -10])
    locations[1]["allowed_vehicle_ids"] = [1]
    locations[2]["allowed_vehicle_ids"] = [2]
    cfg = {
        "locations": locations,
        "vehicles": [{"id": 1}, {"id": 2, "speed": 5}],
        "speed": 2,
        "constraints": {"time_windows": True, "max_route_time": 100},
    }
    result = solve(cfg)

    assert result["status"] == "success"
    slow, fast = result["routes"]
    assert slow["arrival_times"][1] == 5  # 10 / global speed 2
    assert fast["arrival_times"][1] == 2  # 10 / own speed 5


def test_time_matrix_sets_travel_times() -> None:
    locations = line_locations([0, 10])
    locations[1]["time_window"] = [0, 40]
    cfg: dict[str, Any] = {
        "locations": locations,
        "vehicles": [{"id": 1}],
        "constraints": {"time_windows": True},
        "time_matrix": [[0, 50], [50, 0]],
    }
    assert solve(cfg)["status"] == "no_solution"

    cfg["locations"][1]["time_window"] = [0, 60]
    result = solve(cfg)
    assert result["status"] == "success"
    assert result["routes"][0]["arrival_times"][1] == 50
    assert result["total_distance"] == 20  # distances still come from coordinates


def test_callbacks_past_the_matrix_budget_give_the_same_result() -> None:
    locations = line_locations([0, 10, 20, -10, -20])
    locations[2]["time_window"] = [0, 30]
    locations[3]["service_time"] = 3
    cfg = {
        "locations": locations,
        # two speeds -> two time transits; a fractional distance weight -> weighted arc costs
        "vehicles": [{"id": 1, "speed": 2}, {"id": 2, "speed": 5}],
        "constraints": {"time_windows": True},
        "objective": {"weights": {"distance": 0.5, "total_time": 1, "vehicles_used": 10}},
        "solver_options": {"time_limit_seconds": 2},
    }

    def run(budget: int) -> dict[str, Any]:
        namespace: dict[str, Any] = {"__name__": "generated_vrp"}
        exec(compile(generate(cfg), "generated_vrp.py", "exec"), namespace)
        namespace["MATRIX_ENTRY_BUDGET"] = budget
        return namespace["solve_from_config"](cfg)

    with_matrices, with_callbacks = run(10_000_000), run(0)

    assert with_matrices["status"] == "success"
    assert with_callbacks == with_matrices
    assert_feasible(cfg, with_matrices)
