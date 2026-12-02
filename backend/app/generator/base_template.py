BASE_TEMPLATE = """__HEADER__from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

from ortools.constraint_solver import pywrapcp, routing_enums_pb2

EARTH_RADIUS_M = 6_371_008.8  # mean Earth radius
# Entries allowed in transit matrices besides the distance matrix.
MATRIX_ENTRY_BUDGET = 10_000_000


def _coerce_int(value: Any, *, default: int = 0) -> int:
    if value is None:
        return default
    if isinstance(value, bool):
        raise ValueError(f"Expected an integer, got {value!r}")
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if not value.is_integer():
            raise ValueError(f"Expected a whole number, got {value!r}")
        return int(value)
    if isinstance(value, str):
        try:
            return _coerce_int(float(value.strip()))
        except ValueError as exc:
            raise ValueError(f"Expected an integer, got {value!r}") from exc
    raise ValueError(f"Expected an integer, got {value!r}")


def create_data_model(cfg: dict[str, Any]) -> dict[str, Any]:
    data: dict[str, Any] = {}
    data["locations"] = cfg.get("locations", [])
    data["vehicles"] = cfg.get("vehicles", [])
    data["depot_index"] = cfg.get("depot_index", 0)
    data["distance_metric"] = cfg.get("distance_metric", "euclidean")
    data["distance_scale"] = cfg.get("distance_scale", 1.0)
    data["speed"] = cfg.get("speed")
    data["time_matrix"] = cfg.get("time_matrix")

    if str(data["distance_metric"]).lower() == "matrix":
        data["distance_matrix"] = cfg.get("distance_matrix")

    data["constraints"] = cfg.get("constraints") or {}
    data["solver_options"] = cfg.get("solver_options") or {}
    data["pickups_deliveries"] = cfg.get("pickups_deliveries")
    data["penalties"] = cfg.get("penalties")
    data["resources"] = cfg.get("resources")
    data["objective"] = cfg.get("objective") or {}
    data["allow_partial_solution"] = bool(cfg.get("allow_partial_solution"))

    return data


def solve_from_data(data: dict[str, Any]) -> dict[str, Any]:
    locations = data.get("locations") or []
    vehicles = data.get("vehicles") or []
    if not locations:
        raise ValueError("Data must provide at least one location.")
    if not vehicles:
        raise ValueError("Data must provide at least one vehicle.")

    num_locations = len(locations)
    num_vehicles = len(vehicles)

    depot_index = data.get("depot_index", 0)
    if not isinstance(depot_index, int):
        raise ValueError("depot_index must be an integer.")
    if depot_index < 0 or depot_index >= num_locations:
        raise ValueError("depot_index out of range for provided locations.")

    def _node(value: Any, label: str) -> int:
        node = _coerce_int(value)
        if node < 0 or node >= num_locations:
            raise ValueError(f"{label} {node} out of range for {num_locations} locations.")
        return node

    # Each vehicle starts/ends at its own node; depot_index is only the default.
    starts = [
        depot_index if v.get("start_index") is None else _node(v["start_index"], "start_index")
        for v in vehicles
    ]
    ends = [
        depot_index if v.get("end_index") is None else _node(v["end_index"], "end_index")
        for v in vehicles
    ]
    depot_nodes = set(starts) | set(ends)

    def _square_matrix(name: str) -> list[list[int]]:
        matrix = data.get(name)
        if not matrix:
            raise ValueError(f"{name} is required but was not supplied in the input data.")
        if len(matrix) != num_locations or any(len(row) != num_locations for row in matrix):
            raise ValueError(f"{name} must be square with size == number of locations.")
        return [[_coerce_int(cell) for cell in row] for row in matrix]

    def _coord(loc: dict[str, Any], key: str) -> float:
        value = loc.get(key)
        return float(value) if value is not None else 0.0

    def _euclidean(a: dict[str, Any], b: dict[str, Any]) -> float:
        return math.hypot(_coord(a, "x") - _coord(b, "x"), _coord(a, "y") - _coord(b, "y"))

    # Great-circle distance in meters; x is longitude and y latitude, in degrees.
    def _haversine(a: dict[str, Any], b: dict[str, Any]) -> float:
        lat1, lat2 = math.radians(_coord(a, "y")), math.radians(_coord(b, "y"))
        dlat = lat2 - lat1
        dlon = math.radians(_coord(b, "x") - _coord(a, "x"))
        h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
        return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(h)))

    metric = str(data.get("distance_metric", "euclidean")).lower()
    if metric == "matrix":
        distance_scale = 1.0
        dist_matrix = _square_matrix("distance_matrix")
    else:
        measure = _haversine if metric == "haversine" else _euclidean
        distance_scale = float(data.get("distance_scale") or 1.0)
        # OR-Tools needs integer arcs; distance_scale keeps small ones above zero.
        dist_matrix = [
            [round(measure(a, b) * distance_scale) for b in locations] for a in locations
        ]

    # Travel time: the time matrix, else unscaled distance / speed (a vehicle's speed wins).
    time_matrix = _square_matrix("time_matrix") if data.get("time_matrix") else None
    global_speed = float(data.get("speed") or 1.0)
    vehicle_speeds = [float(v.get("speed") or global_speed) for v in vehicles]
    if any(speed <= 0 for speed in vehicle_speeds):
        raise ValueError("speed must be positive.")

    def travel_time(from_node: int, to_node: int, speed: float) -> int:
        if time_matrix is not None:
            return time_matrix[from_node][to_node]
        return round(dist_matrix[from_node][to_node] / distance_scale / speed)

    # Depot loading happens before departure, unloading after the final arrival.
    service_times: list[int] = []
    unloading_times: list[int] = []
    for node, loc in enumerate(locations):
        service = _coerce_int(loc.get("service_time"), default=0)
        unloading = 0
        if node in depot_nodes:
            service += _coerce_int(loc.get("loading_time"), default=0)
            unloading = _coerce_int(loc.get("unloading_time"), default=0)
        service_times.append(service)
        unloading_times.append(unloading)

    max_arc = max((max(row) for row in dist_matrix), default=0)
    max_travel = (
        max((max(row) for row in time_matrix), default=0)
        if time_matrix is not None
        else math.ceil(max_arc / distance_scale / min(vehicle_speeds))
    )
    window_ends = [
        _coerce_int(loc["time_window"][1]) for loc in locations if loc.get("time_window")
    ]
    # Upper bound on any route's duration, so the horizon never cuts a feasible route.
    horizon = max(
        1,
        max(window_ends, default=0)
        + sum(service_times)
        + sum(unloading_times)
        + max_travel * (num_locations + num_vehicles),
    )
    distance_horizon = max(1, max_arc * (num_locations + num_vehicles))

    objective_weights = (data.get("objective") or {}).get("weights") or {}
    distance_weight = float(
        objective_weights.get("distance", 0.0 if objective_weights else 1.0)
    )

    manager = pywrapcp.RoutingIndexManager(num_locations, num_vehicles, starts, ends)
    routing = pywrapcp.RoutingModel(manager)

    # Matrices are read in C++, unlike callbacks; past the budget, fall back to callbacks.
    matrix_entry_budget = MATRIX_ENTRY_BUDGET

    def register_transit(value: Any) -> int:
        nonlocal matrix_entry_budget
        entries = num_locations * num_locations
        if entries <= matrix_entry_budget:
            matrix_entry_budget -= entries
            return routing.RegisterTransitMatrix(
                [[value(a, b) for b in range(num_locations)] for a in range(num_locations)]
            )

        def callback(from_index: int, to_index: int) -> int:
            return value(manager.IndexToNode(from_index), manager.IndexToNode(to_index))

        return routing.RegisterTransitCallback(callback)

    distance_callback_index = routing.RegisterTransitMatrix(dist_matrix)
    if distance_weight == 1.0:
        arc_cost_index = distance_callback_index
    else:
        arc_cost_index = register_transit(
            lambda a, b: round(dist_matrix[a][b] * distance_weight)
        )
    routing.SetArcCostEvaluatorOfAllVehicles(arc_cost_index)

    def time_transit(speed: float) -> Any:
        def value(from_node: int, to_node: int) -> int:
            return (
                travel_time(from_node, to_node, speed)
                + service_times[from_node]
                + unloading_times[to_node]
            )

        return value

    def has_dimension(name: str) -> bool:
        return name in routing.GetAllDimensionNames()

    def ensure_time_dimension() -> Any:
        if has_dimension("Time"):
            return routing.GetDimensionOrDie("Time")
        # One transit callback per distinct speed; a time matrix is shared by all.
        speeds = [1.0] * num_vehicles if time_matrix is not None else vehicle_speeds
        callback_index = {speed: register_transit(time_transit(speed)) for speed in set(speeds)}
        # Slack == horizon lets vehicles wait for a time window to open.
        if len(callback_index) == 1:
            routing.AddDimension(callback_index[speeds[0]], horizon, horizon, False, "Time")
        else:
            routing.AddDimensionWithVehicleTransits(
                [callback_index[speed] for speed in speeds], horizon, horizon, False, "Time"
            )
        dimension = routing.GetDimensionOrDie("Time")
        for vehicle_id in range(num_vehicles):
            routing.AddVariableMinimizedByFinalizer(dimension.CumulVar(routing.Start(vehicle_id)))
            routing.AddVariableMinimizedByFinalizer(dimension.CumulVar(routing.End(vehicle_id)))
        return dimension

    def ensure_distance_dimension() -> Any:
        if not has_dimension("Distance"):
            routing.AddDimension(distance_callback_index, 0, distance_horizon, True, "Distance")
        return routing.GetDimensionOrDie("Distance")

    def node_indices(node: int) -> list[int]:
        # Depot nodes have one routing index per vehicle start/end that uses them.
        if node not in depot_nodes:
            return [manager.NodeToIndex(node)]
        indices = [routing.Start(v) for v in range(num_vehicles) if starts[v] == node]
        indices += [routing.End(v) for v in range(num_vehicles) if ends[v] == node]
        return indices

    def visit_index(node: int, label: str) -> int:
        if node in depot_nodes:
            raise ValueError(f"{label} {node} is a vehicle start/end node and cannot be used here.")
        return manager.NodeToIndex(node)

__BLOCKS__
    search_params = pywrapcp.DefaultRoutingSearchParameters()
    solver_options = data.get("solver_options", {})

    def _enum_value(enum: Any, option: str, default: str) -> int:
        name = str(solver_options.get(option) or default).strip().upper()
        if name not in enum.Value.keys():
            raise ValueError(f"Unsupported {option}: {name}")
        return enum.Value.Value(name)

    search_params.first_solution_strategy = _enum_value(
        routing_enums_pb2.FirstSolutionStrategy, "first_solution_strategy", "PATH_CHEAPEST_ARC"
    )
    # Christofides aborts the process on negative arc costs, which these create.
    resource_usage = (data.get("resources") or {}).get("usage") or []
    if (
        search_params.first_solution_strategy
        == routing_enums_pb2.FirstSolutionStrategy.CHRISTOFIDES
        and float(objective_weights.get("resource_usage", 0) or 0) > 0
        and any(_coerce_int(u) < 0 for u in resource_usage)
    ):
        raise ValueError(
            "CHRISTOFIDES needs non-negative costs; it can't run with negative "
            "resource usage and a resource_usage weight."
        )
    search_params.local_search_metaheuristic = _enum_value(
        routing_enums_pb2.LocalSearchMetaheuristic, "local_search_metaheuristic", "AUTOMATIC"
    )

    time_limit_seconds = _coerce_int(solver_options.get("time_limit_seconds"), default=10)
    if time_limit_seconds > 0:
        search_params.time_limit.FromSeconds(time_limit_seconds)
    elif search_params.local_search_metaheuristic not in (
        routing_enums_pb2.LocalSearchMetaheuristic.AUTOMATIC,
        routing_enums_pb2.LocalSearchMetaheuristic.GREEDY_DESCENT,
    ):
        raise ValueError("local_search_metaheuristic needs a time_limit_seconds above 0.")
    search_params.log_search = bool(solver_options.get("log_search", False))

    solution = routing.SolveWithParameters(search_params)
    if solution is None:
        return {"status": "no_solution", "solver_status": int(routing.status())}

    time_dimension = routing.GetDimensionOrDie("Time") if has_dimension("Time") else None
    total_distance = 0
    routes: list[dict[str, Any]] = []
    for vehicle_id in range(num_vehicles):
        index = routing.Start(vehicle_id)
        nodes: list[int] = []
        arrival_times: list[int] = []
        while True:
            nodes.append(manager.IndexToNode(index))
            if time_dimension is not None:
                arrival_times.append(solution.Min(time_dimension.CumulVar(index)))
            if routing.IsEnd(index):
                break
            index = solution.Value(routing.NextVar(index))

        used = routing.IsVehicleUsed(solution, vehicle_id)
        route_distance = (
            sum(dist_matrix[a][b] for a, b in zip(nodes, nodes[1:])) if used else 0
        )
        total_distance += route_distance
        route: dict[str, Any] = {
            "vehicle_id": vehicles[vehicle_id].get("id", vehicle_id),
            "vehicle_index": vehicle_id,
            "used": used,
            "nodes": nodes,
            "distance": route_distance,
        }
        if arrival_times:
            route["arrival_times"] = arrival_times
        routes.append(route)

    dropped_nodes = [
        manager.IndexToNode(index)
        for index in range(routing.Size())
        if not routing.IsStart(index) and solution.Value(routing.NextVar(index)) == index
    ]

    return {
        "status": "success",
        "objective": solution.ObjectiveValue(),
        "total_distance": total_distance,
        "routes": routes,
        "dropped_nodes": dropped_nodes,
    }


def solve_from_config(cfg: dict[str, Any]) -> dict[str, Any]:
    try:
        data = create_data_model(cfg)
        return solve_from_data(data)
    except (ValueError, KeyError) as e:
        return {
            "status": "error",
            "error_type": e.__class__.__name__,
            "message": str(e),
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
    json.dump(result, sys.stdout, indent=2, default=str)
    print()


if __name__ == "__main__":
    main()
"""
