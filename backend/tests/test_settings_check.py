"""Warnings about settings that change nothing."""

from __future__ import annotations

import re
from typing import Any

import pytest

from app.generator.settings_check import setting_warnings, used_settings
from app.models import RoutingConfig

from .conftest import generate, line_locations, solve
from .test_random_configs import SEEDS, random_config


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


def test_script_warns_about_settings_it_was_generated_without() -> None:
    raw = config(
        vehicles=[{"id": 1, "capacity": 1}],
        constraints={"capacity": True},
        solver_options={"time_limit_seconds": 1},
    )
    [warning] = solve(config(), raw_cfg=raw)["warnings"]
    assert "generated without `capacity`" in warning


def test_used_settings_determine_the_script() -> None:
    """Otherwise the warning above would miss a setting."""
    scripts: dict[tuple[str, ...], set[str]] = {}
    for seed in SEEDS:
        cfg = random_config(seed)
        data = RoutingConfig.model_validate(cfg).model_dump(mode="json")
        assert not [w for w in setting_warnings(data, used_settings(data)) if "generated" in w]
        scripts.setdefault(tuple(used_settings(data)), set()).add(generate(cfg))
    assert all(len(found) == 1 for found in scripts.values())
