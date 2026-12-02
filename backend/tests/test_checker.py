"""The checker must catch broken solutions, or its clean reports would mean nothing."""

from __future__ import annotations

import copy
from typing import TYPE_CHECKING, Any

import pytest

from app.models import RoutingConfig

from .checker import violations
from .conftest import solve

if TYPE_CHECKING:
    from collections.abc import Callable

Data = dict[str, Any]

# Two vehicles share a one-slot depot, and a pickup & delivery pair, skills, an
# allow-list, a custom resource and route limits are all active.
CONFIG: Data = {
    "locations": [
        {"id": 0, "x": 0, "y": 0, "loading_slots": 1, "loading_time": 2, "time_window": [0, 1000]},
        {"id": 1, "x": 10, "y": 0, "demand": 2, "time_window": [0, 500]},
        {"id": 2, "x": 20, "y": 0, "demand": 2},
        {"id": 3, "x": 0, "y": 10, "skills": ["cold"]},
        {"id": 4, "x": 0, "y": 20, "allowed_vehicle_ids": [2]},
    ],
    "vehicles": [{"id": 1, "capacity": 5, "skills": ["cold"]}, {"id": 2, "capacity": 5}],
    "constraints": {
        "capacity": True,
        "time_windows": True,
        "max_route_time": 500,
        "max_route_distance": 500,
    },
    "pickups_deliveries": [{"pickup": 1, "delivery": 2}],
    "resources": {"usage": [0, 1, 1, 1, 1], "capacities": [5, 5]},
    "penalties": [{"node": 4, "penalty": 1000}],
}


def serving(result: Data, node: int) -> int:
    """Index of the vehicle that serves `node`."""
    return next(k for k, route in enumerate(result["routes"]) if node in route["nodes"][1:-1])


def remove(route: Data, node: int) -> None:
    i = route["nodes"].index(node)
    del route["nodes"][i], route["arrival_times"][i]


def insert(route: Data, node: int) -> None:
    route["nodes"].insert(-1, node)
    route["arrival_times"].insert(-1, route["arrival_times"][-1])


def missing(_cfg: Data, result: Data) -> None:
    remove(result["routes"][serving(result, 3)], 3)


def visited_twice(_cfg: Data, result: Data) -> None:
    insert(result["routes"][1 - serving(result, 3)], 3)


def dropped(_cfg: Data, result: Data) -> None:
    missing(_cfg, result)
    result["dropped_nodes"].append(3)


def depot_visited(_cfg: Data, result: Data) -> None:
    insert(result["routes"][0], 0)


def start_end(_cfg: Data, result: Data) -> None:
    result["routes"][0]["nodes"][0] = 1


def used_flag(_cfg: Data, result: Data) -> None:
    result["routes"][0]["used"] = False


def route_distance(_cfg: Data, result: Data) -> None:
    result["routes"][0]["distance"] += 1


def total_distance(_cfg: Data, result: Data) -> None:
    result["total_distance"] += 1


def pair_order(_cfg: Data, result: Data) -> None:
    nodes = result["routes"][serving(result, 1)]["nodes"]
    i, j = nodes.index(1), nodes.index(2)
    nodes[i], nodes[j] = nodes[j], nodes[i]


def pair_split(_cfg: Data, result: Data) -> None:
    k = serving(result, 2)
    remove(result["routes"][k], 2)
    insert(result["routes"][1 - k], 2)


def capacity(cfg: Data, result: Data) -> None:
    cfg["vehicles"][serving(result, 1)]["capacity"] = 1


def resource(cfg: Data, _result: Data) -> None:
    cfg["resources"]["capacities"] = [0, 0]


def travel_time(_cfg: Data, result: Data) -> None:
    times = result["routes"][0]["arrival_times"]
    times[1] = times[0]


def time_window(cfg: Data, result: Data) -> None:
    route = result["routes"][0]
    cfg["locations"][route["nodes"][1]]["time_window"] = [route["arrival_times"][1] + 1] * 2


def arrival_times(_cfg: Data, result: Data) -> None:
    result["routes"][0]["arrival_times"].pop()


def max_route_time(cfg: Data, _result: Data) -> None:
    cfg["constraints"]["max_route_time"] = 1


def max_route_distance(cfg: Data, _result: Data) -> None:
    cfg["constraints"]["max_route_distance"] = 1


def skills(cfg: Data, result: Data) -> None:
    cfg["vehicles"][serving(result, 3)]["skills"] = []


def allowed_vehicles(cfg: Data, _result: Data) -> None:
    cfg["locations"][4]["allowed_vehicle_ids"] = [1]


def loading_slots(_cfg: Data, result: Data) -> None:
    first, second = (route["arrival_times"] for route in result["routes"])
    second[0] = first[0]


def objective(_cfg: Data, result: Data) -> None:
    result["objective"] += 1


BREAKAGES: list[tuple[str, Callable[[Data, Data], None]]] = [
    ("missing", missing),
    ("visited twice", visited_twice),
    ("dropped", dropped),
    ("depot visited", depot_visited),
    ("start/end", start_end),
    ("used flag", used_flag),
    ("route distance", route_distance),
    ("total distance", total_distance),
    ("pair", pair_order),
    ("pair", pair_split),
    ("capacity", capacity),
    ("resource", resource),
    ("travel time", travel_time),
    ("time window", time_window),
    ("arrival times", arrival_times),
    ("max route time", max_route_time),
    ("max route distance", max_route_distance),
    ("skills", skills),
    ("skills", allowed_vehicles),
    ("loading slots", loading_slots),
    ("objective", objective),
]


@pytest.fixture(scope="module")
def solved() -> tuple[Data, Data]:
    result = solve(CONFIG)  # also checks that the unbroken solution passes
    assert result["status"] == "success"
    assert all(route["used"] for route in result["routes"])
    return RoutingConfig.model_validate(CONFIG).model_dump(mode="json"), result


@pytest.mark.parametrize(
    ("kind", "breaks"), BREAKAGES, ids=[breaks.__name__ for _, breaks in BREAKAGES]
)
def test_checker_catches_a_broken_solution(
    solved: tuple[Data, Data], kind: str, breaks: Callable[[Data, Data], None]
) -> None:
    cfg, result = copy.deepcopy(solved)
    breaks(cfg, result)

    found = violations(cfg, result)

    assert any(message.startswith(kind) for message in found), found
