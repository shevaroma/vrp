from __future__ import annotations

import copy
from typing import Any

import pytest

from app.generator.builder import build_script
from app.models import RoutingConfig

from . import fake_roads
from .checker import assert_feasible


def generate(cfg: dict[str, Any]) -> str:
    return build_script(RoutingConfig.model_validate(cfg))


def solve(
    cfg: dict[str, Any],
    raw_cfg: dict[str, Any] | None = None,
    road_tables: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Generate cfg's solver, run it in-process, and check a success against every constraint.

    `raw_cfg` replaces the config the script reads, like a hand-edited file; it isn't checked.
    `road_tables` are looked up beforehand, as in the app.
    """
    cfg = copy.deepcopy(cfg)
    cfg.setdefault("solver_options", {}).setdefault("time_limit_seconds", 2)
    namespace: dict[str, Any] = {"__name__": "generated_vrp"}
    exec(compile(generate(cfg), "generated_vrp.py", "exec"), namespace)
    namespace["ask_road_server"] = fake_roads.ask
    given = {**cfg, "road_tables": road_tables} if road_tables else cfg
    result = namespace["solve_from_config"](raw_cfg if raw_cfg is not None else given)
    if raw_cfg is None:
        assert_feasible(fake_roads.as_matrix(cfg, road_tables), result)
    return result


def line_locations(xs: list[float], demand: int = 0) -> list[dict[str, Any]]:
    """Depot at xs[0], customers along the x axis."""
    return [{"id": i, "x": x, "y": 0, "demand": 0 if i == 0 else demand} for i, x in enumerate(xs)]


def route_of(result: dict[str, Any], vehicle_index: int) -> list[int]:
    return result["routes"][vehicle_index]["location_ids"]


@pytest.fixture
def line5() -> list[dict[str, Any]]:
    return line_locations([0, 10, 20, 30, 40], demand=5)
