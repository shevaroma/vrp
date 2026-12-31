"""The guide's examples and the solved routes it shows.

After changing an example, run `python -m tests.test_guide_examples` in backend/.
Real roads are looked up only then, and kept with the results.
"""

import json
from pathlib import Path
from typing import Any

import pytest

from app import roads
from app.models import RoutingConfig, SolveSuccess

from .conftest import solve

GUIDE = Path(__file__).parents[2] / "guide"
RESULTS = GUIDE / "results.json"
EXAMPLES = {path.stem: path for path in sorted((GUIDE / "examples").glob("*.json"))}


def read(name: str) -> dict[str, Any]:
    cfg: dict[str, Any] = json.loads(EXAMPLES[name].read_text(encoding="utf-8"))
    return cfg


@pytest.mark.parametrize("name", EXAMPLES)
def test_example_solves_as_shown(name: str) -> None:
    shown = json.loads(RESULTS.read_text(encoding="utf-8"))[name]
    result = solve(read(name), road_tables=shown.get("road_tables"))
    assert result["warnings"] == []
    # Equally good plans may differ in their routes.
    for key in ("status", "objective", "dropped_location_ids"):
        assert result[key] == shown[key]


def solve_on_roads(cfg: dict[str, Any]) -> dict[str, Any]:
    tables = roads.tables(cfg)
    result = SolveSuccess.model_validate(solve(cfg, road_tables=tables))
    roads.add_lines(RoutingConfig.model_validate(cfg), result)
    return {**result.model_dump(mode="json"), "road_tables": tables}


if __name__ == "__main__":
    configs = {name: read(name) for name in EXAMPLES}
    solved = {
        name: solve_on_roads(cfg) if cfg.get("distance_metric") == "roads" else solve(cfg)
        for name, cfg in configs.items()
    }
    # One line per example; the roads have many points.
    lines = (f"{json.dumps(name)}: {json.dumps(result)}" for name, result in solved.items())
    RESULTS.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")
