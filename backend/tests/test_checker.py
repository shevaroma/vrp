"""Broken solutions the checker must catch."""

from __future__ import annotations

import copy
from typing import TYPE_CHECKING, Any

import pytest

from app.models import RoutingConfig

from .checker import violations, wrong_explanations
from .conftest import line_locations, solve

if TYPE_CHECKING:
    from collections.abc import Callable

Data = dict[str, Any]

LUNCH = {"duration": 5, "time_window": [6, 15]}
# Each breakage below needs its feature active here.
CONFIG: Data = {
    "locations": [
        {"id": 0, "x": 0, "y": 0, "loading_slots": 1, "loading_time": 2, "time_window": [0, 1000]},
        {"id": 1, "x": 10, "y": 0, "demand": 2, "time_window": [0, 500]},
        {"id": 2, "x": 20, "y": 0, "demand": 2},
        {"id": 3, "x": 0, "y": 10, "skills": ["cold"]},
        {"id": 4, "x": 0, "y": 20, "allowed_vehicle_ids": [2]},
    ],
    "vehicles": [
        {"id": 1, "capacity": 5, "skills": ["cold"], "breaks": [LUNCH]},
        {"id": 2, "capacity": 5, "breaks": [LUNCH]},
    ],
    "constraints": {
        "capacity": True,
        "time_windows": True,
        "max_route_time": 500,
        "max_route_distance": 500,
    },
    "pickups_deliveries": [{"pickup_id": 1, "delivery_id": 2}],
    "resources": {"usage": [0, 1, 1, 1, 1], "capacities": [5, 5]},
    "penalties": [{"location_id": 4, "penalty": 1000}],
}


def serving(result: Data, node: int) -> int:
    return next(
        k for k, route in enumerate(result["routes"]) if node in route["location_ids"][1:-1]
    )


def remove(route: Data, node: int) -> None:
    i = route["location_ids"].index(node)
    del route["location_ids"][i], route["arrival_times"][i]


def insert(route: Data, node: int) -> None:
    route["location_ids"].insert(-1, node)
    route["arrival_times"].insert(-1, route["arrival_times"][-1])


def missing(_cfg: Data, result: Data) -> None:
    remove(result["routes"][serving(result, 3)], 3)


def visited_twice(_cfg: Data, result: Data) -> None:
    insert(result["routes"][1 - serving(result, 3)], 3)


def dropped(_cfg: Data, result: Data) -> None:
    missing(_cfg, result)
    result["dropped_location_ids"].append(3)


def depot_visited(_cfg: Data, result: Data) -> None:
    insert(result["routes"][0], 0)


def start_end(_cfg: Data, result: Data) -> None:
    result["routes"][0]["location_ids"][0] = 1


def used_flag(_cfg: Data, result: Data) -> None:
    result["routes"][0]["used"] = False


def route_distance(_cfg: Data, result: Data) -> None:
    result["routes"][0]["distance"] += 1


def total_distance(_cfg: Data, result: Data) -> None:
    result["total_distance"] += 1


def pair_order(_cfg: Data, result: Data) -> None:
    nodes = result["routes"][serving(result, 1)]["location_ids"]
    i, j = nodes.index(1), nodes.index(2)
    nodes[i], nodes[j] = nodes[j], nodes[i]


def pair_split(_cfg: Data, result: Data) -> None:
    k = serving(result, 2)
    remove(result["routes"][k], 2)
    insert(result["routes"][1 - k], 2)


def ride_time(cfg: Data, result: Data) -> None:
    route = result["routes"][serving(result, 1)]
    at = dict(zip(route["location_ids"][1:-1], route["arrival_times"][1:-1], strict=True))
    cfg["pickups_deliveries"][0]["max_ride_time"] = at[2] - at[1] - 1


def capacity(cfg: Data, result: Data) -> None:
    cfg["vehicles"][serving(result, 1)]["capacity"] = 1


def resource(cfg: Data, _result: Data) -> None:
    cfg["resources"]["capacities"] = [0, 0]


def travel_time(_cfg: Data, result: Data) -> None:
    times = result["routes"][0]["arrival_times"]
    times[1] = times[0]


def time_window(cfg: Data, result: Data) -> None:
    route = result["routes"][0]
    cfg["locations"][route["location_ids"][1]]["time_window"] = [route["arrival_times"][1] + 1] * 2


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


def goods(cfg: Data, _result: Data) -> None:
    cfg["locations"][1]["goods"], cfg["locations"][2]["goods"] = "food", "paint"
    cfg["keep_apart"] = [["paint", "food"]]


def loading_slots(_cfg: Data, result: Data) -> None:
    first, second = (route["arrival_times"] for route in result["routes"])
    second[0] = first[0]


def break_skipped(_cfg: Data, result: Data) -> None:
    result["routes"][0]["breaks"] = []


def break_late(cfg: Data, _result: Data) -> None:
    cfg["vehicles"][0]["breaks"][0]["time_window"] = [0, 1]


def break_cut_short(_cfg: Data, result: Data) -> None:
    result["routes"][0]["breaks"][0]["duration"] = 1


def break_during_work(cfg: Data, result: Data) -> None:
    route = result["routes"][0]
    route["breaks"][0]["start"] = route["arrival_times"][1]
    cfg["locations"][route["location_ids"][1]]["service_time"] = 1


def breaks_at_once(cfg: Data, result: Data) -> None:
    cfg["vehicles"][0]["breaks"] *= 2
    result["routes"][0]["breaks"] *= 2


def work_without_a_break(cfg: Data, result: Data) -> None:
    cfg["vehicles"][0].update(breaks=None, break_after={"work_time": 1, "duration": 1})
    result["routes"][0]["breaks"] = []


def break_after_work_cut_short(cfg: Data, result: Data) -> None:
    duration = result["routes"][0]["breaks"][0]["duration"]
    rule = {"work_time": 999, "duration": duration + 1}
    cfg["vehicles"][0].update(breaks=None, break_after=rule)


def overtime(cfg: Data, _result: Data) -> None:
    cfg["vehicles"][0]["overtime"] = {"after": 1, "cost": 1}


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
    ("ride time", ride_time),
    ("capacity", capacity),
    ("resource", resource),
    ("travel time", travel_time),
    ("time window", time_window),
    ("arrival times", arrival_times),
    ("max route time", max_route_time),
    ("max route distance", max_route_distance),
    ("skills", skills),
    ("skills", allowed_vehicles),
    ("goods", goods),
    ("loading slots", loading_slots),
    ("break", break_skipped),
    ("break", break_late),
    ("break", break_cut_short),
    ("break: vehicle 0 is busy", break_during_work),
    ("break: vehicle 0 takes two", breaks_at_once),
    ("break after work", work_without_a_break),
    ("break: vehicle 0 takes", break_after_work_cut_short),
    ("overtime", overtime),
    ("objective", objective),
]


def cost(_cfg: Data, result: Data) -> None:
    result["costs"][0]["cost"] += 1


def cost_left_out(_cfg: Data, result: Data) -> None:
    result["costs"].pop()


def no_costs(_cfg: Data, result: Data) -> None:
    result["costs"] = None


def time_use(_cfg: Data, result: Data) -> None:
    result["routes"][0]["time_use"]["waiting"] += 1


def late(_cfg: Data, result: Data) -> None:
    result["routes"][0]["late"] = 1


def limit(_cfg: Data, result: Data) -> None:
    result["routes"][0]["limits"][0]["used"] += 1


def limit_left_out(_cfg: Data, result: Data) -> None:
    result["routes"][0]["limits"].pop()


WRONG_EXPLANATIONS: list[tuple[str, Callable[[Data, Data], None]]] = [
    ("costs", cost),
    ("costs", cost_left_out),
    ("costs", no_costs),
    ("time use", time_use),
    ("lateness", late),
    ("limits", limit),
    ("limits", limit_left_out),
]


@pytest.fixture(scope="module")
def solved() -> tuple[Data, Data]:
    result = solve(CONFIG)  # also checks that the unbroken solution passes
    assert result["status"] == "success"
    assert all(route["used"] for route in result["routes"])
    return RoutingConfig.model_validate(CONFIG).model_dump(mode="json"), result


def test_checker_catches_goods_out_of_reach() -> None:
    cfg = {
        "locations": line_locations([0, 10, 20, 30, 40, 50]),
        "vehicles": [{"id": 1, "end_id": 5}],
        "pickups_deliveries": [
            {"pickup_id": 1, "delivery_id": 3},
            {"pickup_id": 2, "delivery_id": 4},
        ],
    }
    result = solve(cfg)
    assert result["routes"][0]["location_ids"] == [0, 1, 2, 3, 4, 5]

    cfg["constraints"] = {"last_in_first_out": True}
    data = RoutingConfig.model_validate(cfg).model_dump(mode="json")
    assert violations(data, result) == ["loading order: vehicle 0 can't reach the goods for 3"]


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


@pytest.mark.parametrize(
    ("kind", "breaks"),
    WRONG_EXPLANATIONS,
    ids=[breaks.__name__ for _, breaks in WRONG_EXPLANATIONS],
)
def test_checker_catches_a_wrong_explanation(
    solved: tuple[Data, Data], kind: str, breaks: Callable[[Data, Data], None]
) -> None:
    cfg, result = copy.deepcopy(solved)
    breaks(cfg, result)

    assert violations(cfg, result) == []
    [message] = wrong_explanations(cfg, result)
    assert message.startswith(kind)
