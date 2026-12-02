from __future__ import annotations

import copy
from typing import Any

import pytest

from app.generator.builder import build_script
from app.models import RoutingConfig

from .checker import assert_feasible


def generate(cfg: dict[str, Any]) -> str:
    return build_script(RoutingConfig.model_validate(cfg))


def solve(cfg: dict[str, Any], raw_cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    """Validate cfg, generate its solver, run it in-process, and check a success.

    A success is checked against every constraint (see checker.py). `raw_cfg` lets a
    test feed the generated script input the API would reject, as a user running the
    script on a hand-edited JSON file does; those results are not checked.
    """
    cfg = copy.deepcopy(cfg)
    cfg.setdefault("solver_options", {}).setdefault("time_limit_seconds", 2)
    namespace: dict[str, Any] = {"__name__": "generated_vrp"}
    exec(compile(generate(cfg), "generated_vrp.py", "exec"), namespace)
    result = namespace["solve_from_config"](raw_cfg if raw_cfg is not None else cfg)
    if raw_cfg is None:
        assert_feasible(cfg, result)
    return result


def line_locations(xs: list[float], demand: int = 0) -> list[dict[str, Any]]:
    """Depot at xs[0], customers along the x axis."""
    return [{"id": i, "x": x, "y": 0, "demand": 0 if i == 0 else demand} for i, x in enumerate(xs)]


def route_of(result: dict[str, Any], vehicle_index: int) -> list[int]:
    return result["routes"][vehicle_index]["nodes"]


@pytest.fixture
def line5() -> list[dict[str, Any]]:
    return line_locations([0, 10, 20, 30, 40], demand=5)
