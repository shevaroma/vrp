"""A downloaded script with changed data: it follows every rule, or refuses to run."""

from __future__ import annotations

import copy
import functools
import json
import random
import subprocess
import sys
from typing import TYPE_CHECKING, Any

import pytest

from app.generator.settings_check import check_included, used_settings
from app.models import RoutingConfig

from . import fake_roads
from .checker import assert_feasible
from .conftest import generate, line_locations
from .test_guide_examples import EXAMPLES, RESULTS as SHOWN, read
from .test_random_configs import SEEDS, random_config

if TYPE_CHECKING:
    from pathlib import Path

Data = dict[str, Any]

# Examples on real roads would need a road server.
NAMES = [name for name in EXAMPLES if read(name).get("distance_metric") != "roads"]
RESULTS = json.loads(SHOWN.read_text(encoding="utf-8"))
WEIGHTS = ("vehicles_used", "fixed_costs", "total_time", "resource_usage", "minimize_max_route")


def settings(cfg: Data) -> set[str]:
    return set(used_settings(RoutingConfig.model_validate(cfg).model_dump(mode="json")))


@functools.cache
def script(source: str) -> Any:
    """The script of a configuration in JSON, loaded as a module."""
    namespace: Data = {"__name__": "generated_vrp"}
    exec(compile(generate(json.loads(source)), "generated_vrp.py", "exec"), namespace)
    namespace["ask_road_server"] = fake_roads.ask
    return namespace


def run(made_from: Data, data: Data) -> Data:
    result: Data = script(json.dumps(made_from))["solve_from_config"](copy.deepcopy(data))
    assert_feasible(data, result)
    return result


def without(cfg: Data, setting: str) -> Data:
    """The same plan with one setting of `used_settings` turned off."""
    cfg = copy.deepcopy(cfg)
    constraints = cfg.setdefault("constraints", {})
    weights = (cfg.get("objective") or {}).get("weights") or {}
    if setting.endswith(" weight"):
        weights[setting.removesuffix(" weight")] = 0
    elif setting in {"capacity", "time_windows", "last_in_first_out"}:
        constraints[setting] = False
    elif setting in {"max_route_distance", "max_route_time"}:
        constraints.pop(setting, None)
    else:
        cfg.pop(setting, None)
    for item in (*cfg["locations"], *cfg["vehicles"], *(cfg.get("pickups_deliveries") or [])):
        item.pop(setting, None)
    if setting == "time_windows":
        weights.pop("tardiness", None)
    if setting == "resources":
        weights.pop("resource_usage", None)
    return cfg


@pytest.mark.parametrize("name", NAMES)
def test_rule_turned_off_is_not_followed(name: str) -> None:
    cfg = read(name)
    for setting in settings(cfg):
        changed = without(cfg, setting)
        assert setting not in settings(changed)
        reused, fresh = run(cfg, changed), run(changed, changed)
        assert (reused["status"], reused.get("objective")) == (
            fresh["status"],
            fresh.get("objective"),
        )
        assert reused["warnings"] == fresh["warnings"]


@pytest.mark.parametrize("name", NAMES)
def test_rule_turned_on_needs_a_new_script(name: str) -> None:
    cfg = read(name)
    for setting in settings(cfg):
        made_from = without(cfg, setting)
        if setting in script(json.dumps(made_from))["INCLUDED_SETTINGS"]:
            continue  # its code came with another setting
        result = run(made_from, cfg)
        assert (result["status"], result["error_type"]) == ("error", "MissingRuleError")
        assert f"generated without `{setting.removesuffix(' weight')}`" in result["message"]
        assert result["message"].endswith("Download the script again.")


@pytest.mark.parametrize("name", NAMES)
def test_script_of_one_example_with_the_data_of_another(name: str) -> None:
    for other in NAMES:
        made_from, data = read(name), read(other)
        result = run(made_from, data)
        # Settings that share their code come together.
        missing = settings(data) - set(script(json.dumps(made_from))["INCLUDED_SETTINGS"])
        if missing:
            assert result["status"] == "error"
            assert all(f"`{item.removesuffix(' weight')}`" in result["message"] for item in missing)
        else:
            assert result["objective"] == RESULTS[other]["objective"]


@pytest.mark.parametrize("seed", SEEDS[:80])
def test_random_script_with_rules_turned_off(seed: int) -> None:
    cfg = random_config(seed)
    used = sorted(settings(cfg))
    for setting in random.Random(seed).sample(used, min(2, len(used))):
        result = run(cfg, without(cfg, setting))  # a success is checked against every constraint
        assert "generated without" not in result.get("message", "")


def test_every_goal_and_rule_is_tested() -> None:
    seen = set().union(*(settings(random_config(seed)) for seed in SEEDS))
    everything = set(script(json.dumps(read("first-plan")))["used_settings"](_everything_on()))
    assert seen >= everything


def _everything_on() -> Data:
    vehicle = dict.fromkeys(("breaks", "break_after", "overtime", "max_route_distance"), 1)
    stop = dict.fromkeys(("skills", "allowed_vehicle_ids", "loading_slots", "loading_time"), 1)
    return {
        "locations": [stop],
        "vehicles": [{**vehicle, "max_route_time": 1}],
        "constraints": dict.fromkeys(("capacity", "time_windows", "last_in_first_out"), 1),
        "pickups_deliveries": [{"max_ride_time": 1}],
        "objective": {"weights": dict.fromkeys(WEIGHTS, 1)},
        **dict.fromkeys(("resources", "penalties", "allow_partial_solution", "keep_apart"), 1),
    }


PAIRS: Data = {
    "locations": line_locations([0, 10, 20, 30, 40], demand=2),
    "vehicles": [{"id": 1, "capacity": 4}, {"id": 2, "capacity": 4}],
    "constraints": {"capacity": True},
    "pickups_deliveries": [{"pickup_id": 1, "delivery_id": 2}, {"pickup_id": 3, "delivery_id": 4}],
    "solver_options": {"time_limit_seconds": 2},
}


def test_capacity_counts_stops_once_the_pairs_are_gone() -> None:
    assert run(PAIRS, PAIRS)["total_distance"] == 80  # one vehicle empties on the way

    for pairs in (None, []):
        cfg = {**PAIRS, "pickups_deliveries": pairs}
        result = run(PAIRS, cfg)
        # Four stops of 2 no longer fit one vehicle.
        assert [route["used"] for route in result["routes"]] == [True, True]
        assert result["total_distance"] == run(cfg, cfg)["total_distance"] == 120


def test_ordinary_capacity_script_refuses_pairs() -> None:
    cfg = {key: value for key, value in PAIRS.items() if key != "pickups_deliveries"}
    result = run(cfg, PAIRS)
    assert result["status"] == "error"
    assert "generated without `pickups_deliveries`" in result["message"]


def test_script_takes_other_stops_vehicles_and_values() -> None:
    cfg = {**PAIRS, "pickups_deliveries": None}
    changed = {
        **cfg,
        "locations": line_locations([0, 10, 20, 30, 40, 50, 60], demand=3),
        "vehicles": [{"id": vehicle, "capacity": 7} for vehicle in (4, 5, 6)],
    }
    result = run(cfg, changed)
    assert result["objective"] == run(changed, changed)["objective"]
    assert [route["vehicle_id"] for route in result["routes"]] == [4, 5, 6]


def test_several_missing_rules_are_named_together() -> None:
    included = ["capacity"]
    data = {"resources": 1, "objective": {"weights": {"total_time": 1}}, "keep_apart": [["a", "b"]]}
    with pytest.raises(ValueError, match="without `resources`, `keep_apart` and `total_time` weig"):
        check_included(data, included)
    check_included({"constraints": {"capacity": True}}, included)


def test_scheduled_run_fails_on_a_missing_rule(tmp_path: Path) -> None:
    cfg = read("first-plan")
    (tmp_path / "solver.py").write_text(generate(cfg))

    def run_file(data: Data) -> tuple[int, Data]:
        (tmp_path / "plan.json").write_text(json.dumps(data))
        command = [sys.executable, "solver.py", "plan.json"]
        proc = subprocess.run(command, cwd=tmp_path, capture_output=True, text=True, timeout=60)
        return proc.returncode, json.loads(proc.stdout)

    code, result = run_file(read("capacity"))
    assert (code, result["status"], result["error_type"]) == (1, "error", "MissingRuleError")
    assert "routes" not in result

    code, result = run_file(without(read("capacity"), "capacity"))
    assert (code, result["status"]) == (0, "success")
