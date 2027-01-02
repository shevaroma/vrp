BASE_TEMPLATE = """__HEADER__from __future__ import annotations

import difflib
import http.client
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
from array import array
from collections import Counter
from itertools import pairwise
from pathlib import Path
from typing import Any, NamedTuple

from ortools.constraint_solver import pywrapcp, routing_enums_pb2
from ortools.util import optional_boolean_pb2

EARTH_RADIUS_M = 6_371_008.8  # mean Earth radius
# Entries allowed in transit matrices besides the distance matrix.
MATRIX_ENTRY_BUDGET = 10_000_000
# Dead ends after which the first search counts as stuck; it usually needs almost none.
STUCK_AFTER_FAILURES = 200_000
RETRY_SECONDS = 10  # for another attempt when there is no time limit
MAX_BREAKS_AFTER_WORK = 30  # per route
# RoutingSearchStatus values.
STATUS_CUT_SHORT, STATUS_FAIL, STATUS_TIMEOUT = 2, 3, 4
# Rules and goals in this script; each can be off, but others need a new download.
INCLUDED_SETTINGS = __INCLUDED_SETTINGS__
# Every field of the data file.
FIELD_RULES: dict[str, Any] = __FIELD_RULES__


def _coerce_int(value: Any, *, default: int = 0) -> int:
    if value is None:
        return default
    if isinstance(value, bool):
        raise ValueError(f"Expected a whole number, got {value!r}.")
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if not value.is_integer():
            raise ValueError(f"Expected a whole number, got {value!r}.")
        return int(value)
    if isinstance(value, str):
        try:
            return _coerce_int(float(value.strip()))
        except ValueError as exc:
            raise ValueError(f"Expected a whole number, got {value!r}.") from exc
    raise ValueError(f"Expected a whole number, got {value!r}.")


__DATA_FUNCTIONS__

__SETTINGS_FUNCTIONS__

__ROAD_FUNCTIONS__


__REPORT_FUNCTIONS__


def solve_from_data(data: dict[str, Any]) -> dict[str, Any]:
    # The app looks up road tables beforehand.
    tables = data.get("road_tables")
    data = checked_data({k: v for k, v in data.items() if k != "road_tables"}, FIELD_RULES)
    check_included(data, INCLUDED_SETTINGS)
    warnings = setting_warnings(data)
    if data.get("distance_metric") == "roads":
        tables = tables or road_tables(data)
        warnings += tables["warnings"]
        own_times = data.get("time_matrix")
        data = {
            **data,
            "distance_metric": "matrix" if own_times else "roads",
            "distance_matrix": tables["distance_matrix"],
            "time_matrix": own_times or tables["time_matrix"],
        }
    result = _solve(without_unused_depot(data))
    result["warnings"] = warnings + result.get("warnings", [])
    return result


# Build the model and search it.
# `deadline` is set on another attempt. With `skip_first`, every stop may be skipped at first and
# the search goes on until none is; the result is only `{"routes": ...}`, for the caller to use.
# `times_first` gives such routes, too: it settles the times of breaks after work before any cost,
# which rarely gets stuck, but makes drivers wait for no reason.
# With `start_routes`, it looks for room for the stops that they skip.
def _solve(
    data: dict[str, Any],
    deadline: float | None = None,
    skip_first: bool = False,
    start_routes: list[list[int]] | None = None,
    times_first: bool = False,
) -> dict[str, Any]:
    started = time.monotonic()
    locations, vehicles = data["locations"], data["vehicles"]
    num_locations = len(locations)
    num_vehicles = len(vehicles)

    # The solver works with nodes: positions in `locations`.
    nodes_by_id = {_coerce_int(loc["id"]): node for node, loc in enumerate(locations)}

    def _node(value: Any, field: str) -> int:
        node = None if value is None else nodes_by_id.get(_coerce_int(value))
        if node is None:
            raise ValueError(f"`{field}` {value} is not the `id` of any location.")
        return node

    def _label(node: int) -> str:
        loc = locations[node]
        return f"location {loc['id']} ({loc['name']})" if loc.get("name") else f"location {loc['id']}"

    # Each vehicle starts/ends at its own node; the depot is only the default.
    depot = 0 if data.get("depot_id") is None else _node(data["depot_id"], "depot_id")
    starts = [
        depot if v.get("start_id") is None else _node(v["start_id"], "start_id") for v in vehicles
    ]
    ends = [depot if v.get("end_id") is None else _node(v["end_id"], "end_id") for v in vehicles]
    depot_nodes = set(starts) | set(ends)

    def _euclidean(a: dict[str, Any], b: dict[str, Any]) -> float:
        return math.hypot(a["x"] - b["x"], a["y"] - b["y"])

    # Great-circle distance in meters; x is longitude and y latitude, in degrees.
    def _haversine(a: dict[str, Any], b: dict[str, Any]) -> float:
        lat1, lat2 = math.radians(a["y"]), math.radians(b["y"])
        dlat = lat2 - lat1
        dlon = math.radians(b["x"] - a["x"])
        h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
        return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(h)))

    metric = data.get("distance_metric") or "euclidean"
    if metric in {"matrix", "roads"}:
        distance_scale = 1.0
        dist_matrix = data["distance_matrix"]
        lengths: list[Any] = dist_matrix
    else:
        measure = _haversine if metric == "haversine" else _euclidean
        distance_scale = float(data.get("distance_scale") or 1.0)
        # Exact distances, for travel times.
        lengths = [array("d", [measure(a, b) for b in locations]) for a in locations]
        # OR-Tools needs integer arcs; distance_scale keeps small ones above zero.
        dist_matrix = [[round(length * distance_scale) for length in row] for row in lengths]
        for node, (row, exact) in enumerate(zip(dist_matrix, lengths)):
            if row.count(0) != exact.count(0):
                near = next(i for i, d in enumerate(row) if d == 0 and exact[i])
                raise ValueError(
                    f"{_label(node)} and {_label(near)} are {exact[near]:.4g} apart, which rounds "
                    f"to 0 with a `distance_scale` of {distance_scale:g}. Raise it to keep more decimals."
                )

    time_matrix = data.get("time_matrix") or None
    global_speed = float(data.get("speed") or 1.0)
    vehicle_speeds = [float(v.get("speed") or global_speed) for v in vehicles]

    def travel_time(from_node: int, to_node: int, speed: float) -> int:
        if time_matrix is not None:
            return time_matrix[from_node][to_node]
        return round(lengths[from_node][to_node] / speed)

    # Depot loading happens before departure, unloading after the final arrival.
    def depot_times(field: str) -> list[int]:
        return [
            _coerce_int(loc.get(field)) if node in depot_nodes else 0
            for node, loc in enumerate(locations)
        ]

    loading_times, unloading_times = depot_times("loading_time"), depot_times("unloading_time")
    service_times = [
        _coerce_int(loc.get("service_time")) + loading
        for loc, loading in zip(locations, loading_times)
    ]

    max_arc = max((max(row) for row in dist_matrix), default=0)
    max_travel = (
        max((max(row) for row in time_matrix), default=0)
        if time_matrix is not None
        else math.ceil(max(max(row) for row in lengths) / min(vehicle_speeds))
    )
    window_ends = [
        _coerce_int(loc["time_window"][1]) for loc in locations if loc.get("time_window")
    ]
    breaks = [item for vehicle in vehicles for item in vehicle.get("breaks") or []]
    window_ends += [item["time_window"][1] for item in breaks]
    # Upper bound on any route's duration, so the horizon never cuts a feasible route.
    longest_time = (
        max(window_ends, default=0)
        + sum(service_times[node] for node in range(num_locations) if node not in depot_nodes)
        # Vehicles may load and unload one after another.
        + sum(service_times[node] for node in starts)
        + sum(unloading_times[node] for node in ends)
        + sum(item["duration"] for item in breaks)
        + max_travel * (num_locations + num_vehicles)
    )

    # A vehicle's longest route time overrides the global one; 0 = no limit.
    def route_time_limit(vehicle: dict[str, Any]) -> int:
        own = vehicle.get("max_route_time")
        return _coerce_int((data.get("constraints") or {}).get("max_route_time") if own is None else own)

    # The most breaks after work that a route may need. Two stretches of work in a row are longer
    # than `work_time`, or the break between them would come later.
    def breaks_after_work(vehicle: dict[str, Any]) -> int:
        rule = vehicle.get("break_after")
        if not rule:
            return 0
        longest = min(longest_time, route_time_limit(vehicle) or longest_time)
        return min(2 * longest // rule["work_time"] + 1, MAX_BREAKS_AFTER_WORK)

    horizon = max(1, longest_time) + max(
        breaks_after_work(v) * v["break_after"]["duration"] if v.get("break_after") else 0
        for v in vehicles
    )
    distance_horizon = max(1, max_arc * (num_locations + num_vehicles))

    objective_weights = (data.get("objective") or {}).get("weights") or {}

    def weight(name: str) -> float:
        return float(objective_weights.get(name) or 0)

    # Without any goal the routes would be arbitrary, so distance is the default.
    distance_weight = weight("distance") if any(objective_weights.values()) else 1.0

    # OR-Tools needs whole costs: scale fractions up instead of rounding them away.
    fixed_costs = [
        weight("vehicles_used") + weight("fixed_costs") * float(v.get("fixed_cost") or 0)
        for v in vehicles
    ]
    overtime_costs = [float((v.get("overtime") or {}).get("cost") or 0) for v in vehicles]
    fractions = [distance_weight, distance_scale, *fixed_costs, *overtime_costs]
    fractions += map(weight, objective_weights)
    cost_precision = next(
        (
            10**digits
            for digits in range(6)
            if all(abs(f * 10**digits - round(f * 10**digits)) < 1e-6 for f in fractions)
        ),
        10**6,
    )

    # More than any plan that serves every stop costs, in scaled units.
    usage = [_coerce_int(u) for u in (data.get("resources") or {}).get("usage") or []]
    plan_cost_bound = distance_weight * distance_horizon + distance_scale * (
        sum(fixed_costs)
        + sum(overtime_costs) * horizon
        + weight("total_time") * num_vehicles * horizon
        + weight("minimize_max_route") * max(horizon, distance_horizon / distance_scale)
        + weight("resource_usage") * sum(max(u, 0) for u in usage) * num_vehicles
        + weight("tardiness") * horizon * (num_locations + 2 * num_vehicles)
    )
    penalty_total = sum(_coerce_int(p.get("penalty")) for p in data.get("penalties") or [])
    if max(horizon, distance_horizon, plan_cost_bound + penalty_total * distance_scale) >= 2**63:
        raise ValueError("The numbers add up to more than the solver can handle.")
    # Keep all costs together within OR-Tools' int64 objective.
    largest_total = (plan_cost_bound + penalty_total * distance_scale) * num_locations
    while cost_precision > 1 and largest_total * cost_precision > 2**62:
        cost_precision //= 10

    # A cost in the solver's units, comparable with scaled distances.
    def cost(value: float) -> int:
        units = round(value * distance_scale * cost_precision)
        if value > 0 and units == 0:
            raise ValueError(
                f"A cost of {value:g} rounds to 0 with a `distance_scale` of {distance_scale:g}."
            )
        return units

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
    cost_per_distance = distance_weight * cost_precision
    if distance_weight > 0 and round(cost_per_distance) == 0:
        raise ValueError(f"The `distance` weight {distance_weight:g} is too small.")
    routing.SetArcCostEvaluatorOfAllVehicles(
        distance_callback_index
        if cost_per_distance == 1
        else register_transit(lambda a, b: round(dist_matrix[a][b] * cost_per_distance))
    )

    # A quantity that depends only on the location a vehicle leaves.
    def register_node_transit(values: list[int]) -> int:
        if weight("minimize_max_route") > 0:
            # For vans that fit one stop, OR-Tools has a shortcut for such quantities
            # that ignores the longest route; a two-location transit avoids it.
            return register_transit(lambda a, b: values[a])
        return routing.RegisterUnaryTransitVector(values)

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

    time_transits: list[int] = []  # one per vehicle, once the Time dimension exists
    break_intervals: list[list[Any]] = [[] for _ in vehicles]  # one per break of each vehicle
    improve_times: list[Any] = []  # functions that turn a finished plan into one with better times
    drop_penalties: dict[int, int] = {}  # optional stop -> cost of skipping it
    default_penalties: dict[int, int] = {}  # the ones allow_partial_solution adds
    refill_savings: dict[int, int] = {}  # stop with negative usage -> resource cost it saves
    warnings: list[str] = []
    changes: dict[str, list[int]] = {}  # "capacity" or "resource" -> what each location adds
    route_limits: list[dict[str, int | None]] = [{} for _ in vehicles]  # for the result

    def register_limit(name: str, added: list[int], limits: list[int | None]) -> None:
        changes[name] = added
        for own, limit in zip(route_limits, limits):
            own[name] = limit

    def check_travel_times() -> None:
        has_speeds = data.get("speed") or all(v.get("speed") for v in vehicles)
        if metric == "haversine" and not has_speeds:
            raise ValueError("Real coordinates need a `speed`, in meters per time unit.")
        if metric == "roads" and time_matrix is None:
            raise ValueError("Real roads need a `time_unit` in `road_options`.")
        fastest = max(vehicle_speeds)
        trips = [(a, b) for a, row in enumerate(lengths) for b, length in enumerate(row) if length]
        moves = len(trips)
        instant = sum(travel_time(a, b, fastest) == 0 for a, b in trips)
        if instant * 2 >= max(moves, 1):
            raise ValueError(
                f"{instant} of {moves} trips are shorter than half a time unit and would take "
                "no time. Use a smaller time unit, such as seconds instead of minutes."
            )

    def ensure_time_dimension() -> Any:
        if has_dimension("Time"):
            return routing.GetDimensionOrDie("Time")
        if time_matrix is None or metric == "roads":
            check_travel_times()
        # One transit callback per distinct speed; a time matrix is shared by all.
        speeds = [1.0] * num_vehicles if time_matrix is not None else vehicle_speeds
        callback_index = {speed: register_transit(time_transit(speed)) for speed in set(speeds)}
        time_transits.extend(callback_index[speed] for speed in speeds)
        # Slack == horizon lets vehicles wait for a time window to open.
        routing.AddDimensionWithVehicleTransits(time_transits, horizon, horizon, False, "Time")
        dimension = routing.GetDimensionOrDie("Time")
        for vehicle_id, vehicle in enumerate(vehicles):
            if vehicle.get("break_after"):
                continue  # these depend on the breaks
            routing.AddVariableMinimizedByFinalizer(dimension.CumulVar(routing.Start(vehicle_id)))
            routing.AddVariableMinimizedByFinalizer(dimension.CumulVar(routing.End(vehicle_id)))
        return dimension

    # Time since a vehicle's start, which can be late.
    def ensure_duration_dimension() -> Any:
        if not has_dimension("Route duration"):
            time_dimension = ensure_time_dimension()
            routing.AddDimensionWithVehicleTransits(
                time_transits, horizon, horizon, True, "Route duration"
            )
            dimension = routing.GetDimensionOrDie("Route duration")
            for vehicle_id in range(num_vehicles):
                start_var = time_dimension.CumulVar(routing.Start(vehicle_id))
                end_var = time_dimension.CumulVar(routing.End(vehicle_id))
                duration = dimension.CumulVar(routing.End(vehicle_id))
                routing.solver().Add(duration == end_var - start_var)
        return routing.GetDimensionOrDie("Route duration")

    def ensure_distance_dimension() -> Any:
        if not has_dimension("Distance"):
            routing.AddDimension(distance_callback_index, 0, distance_horizon, True, "Distance")
        return routing.GetDimensionOrDie("Distance")

    # Time from a vehicle's start straight to its end.
    def idle_time(vehicle_id: int) -> int:
        a, b = starts[vehicle_id], ends[vehicle_id]
        return time_transit(vehicle_speeds[vehicle_id])(a, b)

    # Limit a route's length; a vehicle that stays at its start has none.
    def limit_span(dimension: Any, vehicle_id: int, limit: int, idle_span: int) -> None:
        start_var = dimension.CumulVar(routing.Start(vehicle_id))
        end_var = dimension.CumulVar(routing.End(vehicle_id))
        if max(idle_span, end_var.Min() - start_var.Max()) <= limit:
            dimension.SetSpanUpperBoundForVehicle(limit, vehicle_id)
        else:
            used = routing.ActiveVehicleVar(vehicle_id)
            routing.solver().Add((end_var - start_var) * used <= limit)

    # A stop with this penalty is skipped only as a last resort.
    def last_resort_penalty() -> int:
        bound = plan_cost_bound * cost_precision + sum(drop_penalties.values())
        return min(math.ceil(bound) + 1, 2**62 // num_locations)

    def node_indices(node: int) -> list[int]:
        # Depot nodes have one routing index per vehicle start/end that uses them.
        if node not in depot_nodes:
            return [manager.NodeToIndex(node)]
        indices = [routing.Start(v) for v in range(num_vehicles) if starts[v] == node]
        indices += [routing.End(v) for v in range(num_vehicles) if ends[v] == node]
        return indices

    def visit_index(node: int, field: str) -> int:
        if node in depot_nodes:
            raise ValueError(f"`{field}` cannot be {_label(node)}, because it is a depot.")
        return manager.NodeToIndex(node)

    # Each rule below runs only if the data uses it.
    rules = set(used_settings(data))

__BLOCKS__

    must_serve = [
        node
        for node in range(num_locations)
        if node not in depot_nodes and node not in drop_penalties
    ]
    if skip_first:
        drop_penalties.update(dict.fromkeys(must_serve, last_resort_penalty()))
    for node, penalty in drop_penalties.items():
        routing.AddDisjunction([manager.NodeToIndex(node)], penalty + refill_savings.get(node, 0))

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    solver_options = data.get("solver_options") or {}

    def _enum_value(enum: Any, option: str, default: str) -> int:
        name = str(solver_options.get(option) or default).strip().upper()
        if name not in enum.Value.keys():
            raise ValueError(f"`{option}` cannot be `{name}`.")
        return enum.Value.Value(name)

    search_params.first_solution_strategy = _enum_value(
        routing_enums_pb2.FirstSolutionStrategy, "first_solution_strategy", "PATH_CHEAPEST_ARC"
    )
    search_params.local_search_metaheuristic = _enum_value(
        routing_enums_pb2.LocalSearchMetaheuristic, "local_search_metaheuristic", "AUTOMATIC"
    )

    stops_by_itself = search_params.local_search_metaheuristic in (
        routing_enums_pb2.LocalSearchMetaheuristic.AUTOMATIC,
        routing_enums_pb2.LocalSearchMetaheuristic.GREEDY_DESCENT,
    )

    time_limit_seconds = _coerce_int(solver_options.get("time_limit_seconds"), default=10)
    if time_limit_seconds > 0:
        search_params.time_limit.FromSeconds(time_limit_seconds)
    elif not stops_by_itself:
        raise ValueError("`local_search_metaheuristic` needs a `time_limit_seconds` above 0.")
    search_params.log_search = bool(solver_options.get("log_search", False))
    # OR-Tools' time optimizer shortens the longest route without seeing how late stops get,
    # and starts routes with breaks at any time that fits, often much too late.
    if any(break_intervals) or (weight("tardiness") > 0 and weight("minimize_max_route") > 0):
        search_params.disable_scheduling_beware_this_may_degrade_performance = True

    # Pairs free their space again, so their total says nothing.
    room = [limits.get("capacity") for limits in route_limits]
    if "capacity" in changes and not data.get("pickups_deliveries") and None not in room:
        demand, capacity = sum(changes["capacity"][node] for node in must_serve), sum(room)
        if demand > capacity:
            return {
                "status": "no_solution",
                "solver_status": STATUS_FAIL,
                "reason": f"The stops have a `demand` of {demand} together, but the vehicles have "
                f"a `capacity` of only {capacity}. Add vehicles, raise their capacity, or allow "
                "partial solutions.",
                "warnings": warnings,
            }

    if deadline is None:
        deadline = started + (time_limit_seconds or RETRY_SECONDS)
    else:
        search_params.time_limit.FromMilliseconds(_milliseconds_to(deadline))
    if skip_first or (times_first and start_routes is None):
        needed = [manager.NodeToIndex(node) for node in must_serve]
        # Inserting whole pairs gets stuck less often than adding one stop after another.
        search_params.first_solution_strategy = (
            routing_enums_pb2.FirstSolutionStrategy.PARALLEL_CHEAPEST_INSERTION
            if data.get("pickups_deliveries")
            else routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
        )
        return {"routes": _serve_all(routing, search_params, needed)}

    solver = routing.solver()
    found: list[bool] = []
    routing.AddAtSolutionCallback(lambda: found or found.append(True))

    def halfway() -> float:
        return (time.monotonic() + deadline) / 2

    # Dead ends are slow with breaks after work, so half of the time is for another attempt.
    has_work_breaks = any(vehicle.get("break_after") for vehicle in vehicles)
    give_up_at = [halfway() if has_work_breaks else deadline]
    most_failures = [STUCK_AFTER_FAILURES]

    def is_stuck() -> bool:
        return solver.Failures() > most_failures[-1] or time.monotonic() > give_up_at[-1]

    routing.AddSearchMonitor(solver.CustomLimit(lambda: not found and is_stuck()))
    reading: list[bool] = []
    routing.AddSearchMonitor(solver.CustomLimit(lambda: bool(reading and found)))

    # Without this limit, OR-Tools goes on to look for better times.
    def read_routes(routes: list[list[int]]) -> Any:
        found.clear()
        reading.append(True)
        most_failures.append(solver.Failures() + STUCK_AFTER_FAILURES)
        give_up_at.append(max(halfway(), time.monotonic() + 0.2))
        plan = routing.ReadAssignmentFromRoutes(routes, True)
        reading.clear()
        return plan

    # The search goes on from a plan that was already found.
    def search_from(plan: Any) -> tuple[Any, int]:
        search_params.time_limit.FromMilliseconds(_milliseconds_to(deadline))
        better = routing.SolveFromAssignmentWithParameters(plan, search_params)
        return better or plan, int(routing.status())

    if start_routes is None:
        solution = routing.SolveWithParameters(search_params)
        status = int(routing.status())
    else:
        # Too slow for every search: takes part of a route apart to fit skipped stops in.
        search_params.local_search_operators.use_inactive_lns = optional_boolean_pb2.BOOL_TRUE
        routing.CloseModelWithParameters(search_params)
        if plan := read_routes(start_routes):
            solution, status = search_from(plan)
        else:
            solution = routing.SolveWithParameters(search_params)
            status = int(routing.status())

    path_cheapest_arc = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    has_time = time.monotonic() < deadline - 0.05
    if start_routes is not None:
        pass  # the caller has a plan already
    elif status == STATUS_CUT_SHORT and has_time:  # CHRISTOFIDES may stop at its first plan
        solution, status = search_from(solution)
    elif solution is None and status in (STATUS_FAIL, STATUS_TIMEOUT):
        stuck = status == STATUS_TIMEOUT or is_stuck()
        if search_params.first_solution_strategy != path_cheapest_arc:
            if has_time:
                options = {**solver_options, "first_solution_strategy": "PATH_CHEAPEST_ARC"}
                return _solve({**data, "solver_options": options}, deadline)
            status = STATUS_TIMEOUT
        elif stuck:  # otherwise PATH_CHEAPEST_ARC tried everything, so there is no plan
            status = STATUS_TIMEOUT
            routes = None
            if has_time and has_work_breaks:
                routes = _solve(data, halfway(), times_first=True)["routes"]
            if has_time and routes is None:
                routes = _solve(data, deadline, skip_first=True, times_first=True)["routes"]
            if routes is not None:
                if plan := read_routes(routes):
                    solution, status = search_from(plan)
                else:
                    return _solve(data, deadline, start_routes=routes, times_first=True)
    if solution is None:
        return {"status": "no_solution", "solver_status": status, "warnings": warnings}

    skips = any(
        solution.Value(routing.NextVar(index)) == index
        for index in map(manager.NodeToIndex, default_penalties)
    )
    if (
        skips
        and start_routes is None
        and status != STATUS_CUT_SHORT
        and stops_by_itself
        and time.monotonic() < deadline - 0.05
    ):
        # Skipping is only a last resort, so search a little longer.
        seconds = time_limit_seconds or RETRY_SECONDS
        options = {
            **solver_options,
            "local_search_metaheuristic": "GUIDED_LOCAL_SEARCH",
            "time_limit_seconds": seconds,
        }
        better = _solve(
            {**data, "solver_options": options},
            min(deadline, time.monotonic() + seconds / 10),
            start_routes=_stops_by_route(routing, solution),
        )
        if better["status"] == "success":
            return better

    for improve in improve_times:
        solution = improve(solution, read_routes)
    time_dimension = routing.GetDimensionOrDie("Time") if has_dimension("Time") else None
    tables = Tables(
        dist_matrix,
        travel_time,
        service_times,
        loading_times,
        unloading_times,
        [(loc.get("time_window") or [0, None])[1] for loc in locations]
        if weight("tardiness")
        else None,
        changes,
    )
    instant_trips = distance_cost = resource_used = 0
    routes: list[dict[str, Any]] = []
    for vehicle_id, vehicle in enumerate(vehicles):
        index = routing.Start(vehicle_id)
        nodes: list[int] = []
        times: list[int] = []
        while True:
            nodes.append(manager.IndexToNode(index))
            if time_dimension is not None:
                times.append(solution.Min(time_dimension.CumulVar(index)))
            if routing.IsEnd(index):
                break
            index = solution.Value(routing.NextVar(index))

        route: dict[str, Any] = {
            "vehicle_id": vehicle["id"],
            "vehicle_index": vehicle_id,
            "used": routing.IsVehicleUsed(solution, vehicle_id),
            "location_ids": [locations[node]["id"] for node in nodes],
            "distance": 0,
        }
        routes.append(route)
        if not route["used"]:
            route |= {"arrival_times": times} if times else {}
            route |= {"overtime": 0} if vehicle.get("overtime") else {}
            continue

        taken = [
            {"start": solution.StartValue(item), "duration": solution.DurationValue(item)}
            for item in break_intervals[vehicle_id]
            if solution.PerformedValue(item) and times[0] <= solution.StartValue(item) < times[-1]
        ]
        breaks = sorted(taken, key=lambda item: item["start"]) if break_intervals[vehicle_id] else None
        limits, speed = route_limits[vehicle_id], vehicle_speeds[vehicle_id]
        route |= route_report(vehicle, nodes, times, breaks, limits, tables, speed)
        legs = list(pairwise(nodes))
        distance_cost += sum(round(dist_matrix[a][b] * cost_per_distance) for a, b in legs)
        if "resource" in changes:
            resource_used += levels([changes["resource"][node] for node in nodes[:-1]])[1]
        if times and (time_matrix is None or metric == "roads"):
            instant_trips += sum(
                lengths[a][b] > 0 and travel_time(a, b, speed) == 0 for a, b in legs
            )

    dropped_nodes = [
        manager.IndexToNode(index)
        for index in range(routing.Size())
        if not routing.IsStart(index) and solution.Value(routing.NextVar(index)) == index
    ]
    dropped_location_ids = [locations[node]["id"] for node in dropped_nodes]

    if status == STATUS_CUT_SHORT and dropped_location_ids and start_routes is None:
        if not any(route["used"] for route in routes):
            return {
                "status": "no_solution",
                "solver_status": STATUS_TIMEOUT,
                "warnings": warnings,
            }
        warnings.append(
            f"Time ran out with {len(dropped_location_ids)} "
            f"{'stop' if len(dropped_location_ids) == 1 else 'stops'} skipped. "
            "A longer time limit may serve more of them."
        )
    if instant_trips:
        warnings.append(
            f"Trips shorter than half a time unit, which count as 0: {instant_trips}. "
            "A smaller time unit, such as seconds instead of minutes, is more exact."
        )

    # Leave out costs that exist only inside the solver.
    objective = solution.ObjectiveValue() - sum(refill_savings.values())
    objective -= sum(default_penalties.get(node, 0) for node in dropped_nodes)
    skipped = [drop_penalties[node] for node in dropped_nodes if node not in default_penalties]

    def units(value: float) -> int:
        return round(value * distance_scale * cost_precision)

    parts = cost_parts(data, routes, skipped, resource_used, distance_cost, units, cost_precision)
    return {
        "status": "success",
        "objective": round(objective / cost_precision),
        "costs": reconciled(parts, objective, cost_precision),
        "total_distance": sum(route["distance"] for route in routes),
        "routes": routes,
        "dropped_location_ids": dropped_location_ids,
        "warnings": warnings,
    }


def _milliseconds_to(deadline: float) -> int:
    return max(50, round((deadline - time.monotonic()) * 1000))


# Search until no index in `needed` is skipped; returns the routes as solver indices.
def _serve_all(routing: Any, search_params: Any, needed: list[int]) -> list[list[int]] | None:
    done: list[bool] = []

    def check() -> None:
        if all(routing.NextVar(index).Value() != index for index in needed):
            done.append(True)

    routing.AddAtSolutionCallback(check)
    routing.AddSearchMonitor(routing.solver().CustomLimit(lambda: bool(done)))
    search_params.local_search_metaheuristic = (
        routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    )
    solution = routing.SolveWithParameters(search_params)
    if solution is None or any(solution.Value(routing.NextVar(i)) == i for i in needed):
        return None
    return _stops_by_route(routing, solution)


# The stops of each vehicle as solver indices, without its start and end.
def _stops_by_route(routing: Any, solution: Any) -> list[list[int]]:
    routes = []
    for vehicle_id in range(routing.vehicles()):
        index, route = solution.Value(routing.NextVar(routing.Start(vehicle_id))), []
        while not routing.IsEnd(index):
            route.append(index)
            index = solution.Value(routing.NextVar(index))
        routes.append(route)
    return routes


def solve_from_config(cfg: dict[str, Any]) -> dict[str, Any]:
    try:
        return solve_from_data(cfg)
    except (ValueError, KeyError) as e:
        message = str(e)
        return {
            "status": "error",
            "error_type": e.__class__.__name__,
            "message": message[:1].upper() + message[1:],  # some start with a location
        }


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit("Usage: python __ENTRY_FILENAME__ <config.json>")
    path = Path(sys.argv[1])
    try:
        cfg = json.loads(path.read_text(encoding="utf-8-sig"))
    except OSError as exc:
        sys.exit(f"Cannot read {path}: {exc.strerror or exc}.")
    except ValueError as exc:
        sys.exit(f"{path} is not valid JSON: {exc}.")
    if not isinstance(cfg, dict):
        sys.exit(f"{path} must contain fields in curly brackets.")

    result = solve_from_config(cfg)
    json.dump(result, sys.stdout, indent=2, default=str)
    print()
    if result["status"] == "error":
        sys.exit(1)


if __name__ == "__main__":
    main()
"""
