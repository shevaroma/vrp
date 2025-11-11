BASE_TEMPLATE = """#!/usr/bin/env python3
\"\"\"
Auto-generated VRP solver produced by the VRP configurator.

Usage:
    python __ENTRY_FILENAME__ <config.json>
\"\"\"

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List

from ortools.constraint_solver import pywrapcp, routing_enums_pb2


def solve_from_config(cfg: Dict[str, Any]) -> Dict[str, Any]:
    locations = cfg.get("locations") or []
    vehicles = cfg.get("vehicles") or []
    if not locations:
        raise ValueError("Configuration must provide at least one location.")
    if not vehicles:
        raise ValueError("Configuration must provide at least one vehicle.")

    depot_index = cfg.get("depot_index", 0)
    if not isinstance(depot_index, int):
        raise ValueError("depot_index must be an integer.")
    if depot_index < 0 or depot_index >= len(locations):
        raise ValueError("depot_index out of range for provided locations.")

    dist_matrix = None
__DISTANCE_BLOCK__

    if dist_matrix is None:
        raise ValueError("Distance matrix was not constructed. Check distance_metric settings.")

    manager = pywrapcp.RoutingIndexManager(len(locations), len(vehicles), depot_index)
    routing = pywrapcp.RoutingModel(manager)

    def distance_callback(from_index: int, to_index: int) -> int:
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return int(dist_matrix[from_node][to_node])

    transit_callback_index = routing.RegisterTransitCallback(distance_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_callback_index)

__BLOCKS__

    search_params = routing_enums_pb2.DefaultRoutingSearchParameters()
    solver_options = cfg.get("solver_options", {})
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
