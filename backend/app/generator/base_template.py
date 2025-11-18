BASE_TEMPLATE = """#!/usr/bin/env python3
\"\"\"
Auto-generated VRP solver produced by the VRP configurator.

Usage:
    python __ENTRY_FILENAME__ <config.json>
\"\"\"

from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List

from ortools.constraint_solver import pywrapcp, routing_enums_pb2


def create_data_model(cfg: Dict[str, Any]) -> Dict[str, Any]:
    \"\"\"Convert raw configuration into a clean data model used by the solver.\"\"\"
    data: Dict[str, Any] = {}
    data["locations"] = cfg.get("locations", [])
    data["vehicles"] = cfg.get("vehicles", [])
    data["depot_index"] = cfg.get("depot_index", 0)
    data["distance_metric"] = cfg.get("distance_metric", "euclidean")

    if data["distance_metric"] == "matrix":
        data["distance_matrix"] = cfg.get("distance_matrix")

    data["constraints"] = cfg.get("constraints", {})
    data["solver_options"] = cfg.get("solver_options", {})
    data["pickups_deliveries"] = cfg.get("pickups_deliveries")
    data["penalties"] = cfg.get("penalties")
    data["resources"] = cfg.get("resources")
    data["objective"] = cfg.get("objective", {})

    # Keep original cfg for blocks that still expect legacy access
    data["_cfg"] = cfg

    return data


def solve_from_data(data: Dict[str, Any]) -> Dict[str, Any]:
    \"\"\"Solve using a plain data dict (independent of config formatting).\"\"\"
    locations = data.get("locations") or []
    vehicles = data.get("vehicles") or []
    if not locations:
        raise ValueError("Data must provide at least one location.")
    if not vehicles:
        raise ValueError("Data must provide at least one vehicle.")

    depot_index = data.get("depot_index", 0)
    if not isinstance(depot_index, int):
        raise ValueError("depot_index must be an integer.")
    if depot_index < 0 or depot_index >= len(locations):
        raise ValueError("depot_index out of range for provided locations.")

    metric = str(data.get("distance_metric", "euclidean")).lower()

    dist_matrix = None

    if metric == "matrix":
        matrix = data.get("distance_matrix")
        if not matrix:
            raise ValueError(
                "distance_metric=='matrix' but no distance_matrix supplied in the input data."
            )
        dist_matrix = matrix
    else:
        def _coord(loc: Dict[str, Any], key: str) -> float:
            value = loc.get(key)
            return float(value) if value is not None else 0.0

        dist_matrix = [
            [
                int(
                    round(
                        math.hypot(
                            _coord(a, "x") - _coord(b, "x"),
                            _coord(a, "y") - _coord(b, "y"),
                        )
                    )
                )
                for b in locations
            ]
            for a in locations
        ]
        # Fall back to zero matrix if coordinates are missing.
        if not any(loc.get("x") for loc in locations) and not any(loc.get("y") for loc in locations):
            dist_matrix = [[0 for _ in locations] for _ in locations]

    manager = pywrapcp.RoutingIndexManager(len(locations), len(vehicles), depot_index)
    routing = pywrapcp.RoutingModel(manager)

    def distance_callback(from_index: int, to_index: int) -> int:
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return int(dist_matrix[from_node][to_node])

    transit_callback_index = routing.RegisterTransitCallback(distance_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_callback_index)

__BLOCKS__

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    solver_options = data.get("solver_options", {})
    strategy_name = str(solver_options.get("first_solution_strategy", "PATH_CHEAPEST_ARC")).upper()
    if hasattr(routing_enums_pb2.FirstSolutionStrategy, strategy_name):
        search_params.first_solution_strategy = getattr(
            routing_enums_pb2.FirstSolutionStrategy, strategy_name
        )
    else:
        raise ValueError(f"Unsupported first_solution_strategy: {strategy_name}")

    time_limit_seconds = int(solver_options.get("time_limit_seconds", 10))
    if time_limit_seconds > 0:
        search_params.time_limit.FromSeconds(time_limit_seconds)
    search_params.log_search = bool(solver_options.get("log_search", False))

    solution = routing.SolveWithParameters(search_params)
    if solution is None:
        return {"status": "no_solution"}

    total_distance = 0
    routes: List[Dict[str, Any]] = []
    for vehicle_id in range(len(vehicles)):
        index = routing.Start(vehicle_id)
        route = []
        route_distance = 0
        while not routing.IsEnd(index):
            node_index = manager.IndexToNode(index)
            route.append(node_index)
            previous = index
            index = solution.Value(routing.NextVar(index))
            route_distance += routing.GetArcCostForVehicle(previous, index, vehicle_id)
        route.append(manager.IndexToNode(index))
        total_distance += route_distance
        routes.append(
            {
                "vehicle_id": vehicle_id,
                "nodes": route,
                "distance": route_distance,
            }
        )

    return {
        "status": "success",
        "objective": solution.ObjectiveValue(),
        "total_distance": total_distance,
        "routes": routes,
    }


def solve_from_config(cfg: Dict[str, Any]) -> Dict[str, Any]:
    \"\"\"Compatibility wrapper: config → data → solver.\"\"\"
    data = create_data_model(cfg)
    return solve_from_data(data)


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python __ENTRY_FILENAME__ <config.json>")
        raise SystemExit(1)

    config_path = Path(sys.argv[1])
    if not config_path.exists():
        raise FileNotFoundError(f"Config file not found: {config_path}")

    with config_path.open("r", encoding="utf-8") as fh:
        cfg = json.load(fh)

    result = solve_from_config(cfg)
    json.dump(result, sys.stdout, indent=2)
    print()


if __name__ == "__main__":
    main()
"""
