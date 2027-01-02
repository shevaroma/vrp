"""Turns what the solver decided into the result. The generated script contains this source."""

from __future__ import annotations

import inspect
from itertools import pairwise
from typing import Any, NamedTuple


class Tables(NamedTuple):
    """What the solver counts with; lists are in the order of the locations."""

    distances: list[list[int]]
    travel_time: Any  # (from_node, to_node, speed) -> time
    service_times: list[int]  # with loading at a start
    loading_times: list[int]
    unloading_times: list[int]
    window_ends: list[int | None] | None  # only if being late has a price
    changes: dict[str, list[int]]  # "capacity" or "resource" -> what each location adds


def levels(changes: list[int]) -> tuple[int, int]:
    """The most a vehicle holds on its way, and what is left; a refill stops at 0."""
    level = highest = 0
    for change in changes:
        level = max(level + change, 0)
        highest = max(highest, level)
    return highest, level


def time_use(
    nodes: list[int],
    times: list[int],
    breaks: list[dict[str, int]] | None,
    tables: Tables,
    speed: float,
) -> dict[str, int]:
    """How a vehicle spends its route time; whatever is left over is waiting."""
    loading = tables.loading_times[nodes[0]] + tables.unloading_times[nodes[-1]]
    split = {
        "driving": sum(tables.travel_time(a, b, speed) for a, b in pairwise(nodes)),
        "service": sum(tables.service_times[node] for node in nodes[:-1])
        - tables.loading_times[nodes[0]],
        "loading": loading,
        "breaks": sum(item["duration"] for item in breaks or []),
    }
    return {**split, "waiting": times[-1] - times[0] - sum(split.values())}


def route_report(
    vehicle: dict[str, Any],
    nodes: list[int],
    times: list[int],
    breaks: list[dict[str, int]] | None,
    limits: dict[str, int | None],
    tables: Tables,
    speed: float,
) -> dict[str, Any]:
    """The facts about one used route; `times` is empty without times, `breaks` None without a rule."""
    distance = sum(tables.distances[a][b] for a, b in pairwise(nodes))
    report: dict[str, Any] = {"distance": distance}
    duration = 0
    if times:
        duration = times[-1] - times[0]
        report["arrival_times"] = times
        report["time_use"] = time_use(nodes, times, breaks, tables, speed)
    if breaks is not None:
        report["breaks"] = breaks
    if overtime := vehicle.get("overtime"):
        report["overtime"] = max(0, duration - overtime["after"])
    if tables.window_ends is not None:
        ends = [tables.window_ends[node] for node in nodes]
        report["late"] = sum(
            max(0, time - end) for time, end in zip(times, ends, strict=True) if end is not None
        )
    reached = {
        name: levels([change[node] for node in nodes[:-1]])[0]
        for name, change in tables.changes.items()
    }
    reached |= {"max_route_distance": distance, "max_route_time": duration}
    report["limits"] = [
        {"name": name, "used": reached[name], "limit": limit} for name, limit in limits.items()
    ]
    return report


def cost_parts(
    data: dict[str, Any],
    routes: list[dict[str, Any]],
    skipped: list[int],
    resource_used: int,
    distance_cost: int,
    units: Any,
    precision: int,
) -> list[dict[str, Any]]:
    """What each goal adds to the objective, each `cost` in the solver's whole units.

    `skipped` holds the penalties that are paid, and `units` turns a cost into solver units.
    """
    vehicles = data["vehicles"]
    weights = (data.get("objective") or {}).get("weights") or {}
    used = [route for route in routes if route["used"]]
    own = [vehicles[route["vehicle_index"]] for route in used]
    spans = [sum((route.get("time_use") or {}).values()) for route in used]
    timed = any("time_use" in route for route in used)
    distances = [route["distance"] for route in used]

    def weight(name: str) -> float:
        return float(weights.get(name) or 0)

    parts: list[dict[str, Any]] = []

    def add(name: str, measure: str, amount: float, cost: int) -> None:
        parts.append({"name": name, "measure": measure, "amount": amount, "cost": cost})

    if weight("distance") or not any(weights.values()):
        add("distance", "distance", sum(distances), distance_cost)
    for_using = len(used) * units(weight("vehicles_used"))
    if weight("vehicles_used"):
        add("vehicles_used", "vehicles", len(used), for_using)
    if weight("fixed_costs"):
        fixed = [float(vehicle.get("fixed_cost") or 0) for vehicle in own]
        both = [units(weight("vehicles_used") + weight("fixed_costs") * cost) for cost in fixed]
        add("fixed_costs", "cost", sum(fixed), sum(both) - for_using)
    if weight("total_time"):
        add("total_time", "time", sum(spans), sum(spans) * units(weight("total_time")))
    if any(vehicle.get("overtime") for vehicle in vehicles):
        late = [
            (route.get("overtime") or 0, vehicle) for route, vehicle in zip(used, own, strict=True)
        ]
        paid = [time * units(vehicle["overtime"]["cost"]) for time, vehicle in late if time]
        add("overtime", "time", sum(time for time, _ in late), sum(paid))
    if weight("tardiness"):
        late_times = sum(route["late"] for route in used)
        add("tardiness", "time", late_times, late_times * units(weight("tardiness")))
    if weight("resource_usage"):
        cost = resource_used * units(weight("resource_usage"))
        add("resource_usage", "units", resource_used, cost)
    if weight("minimize_max_route"):
        longest = max(spans if timed else distances, default=0)
        # Distances are scaled already.
        each = weight("minimize_max_route")
        rate = units(each) if timed else round(each * precision)
        add("minimize_max_route", "time" if timed else "distance", longest, longest * rate)
    if data.get("penalties"):
        add("penalties", "stops", len(skipped), sum(skipped))
    return parts


def reconciled(
    parts: list[dict[str, Any]], objective: int, precision: int
) -> list[dict[str, Any]] | None:
    """The parts in the units of the result, or None if they don't explain the whole objective."""
    if sum(part["cost"] for part in parts) != objective:
        return None
    return [
        {
            **part,
            "cost": part["cost"] / precision
            if part["cost"] % precision
            else part["cost"] // precision,
        }
        for part in parts
    ]


SOURCE = "\n\n\n".join(
    inspect.getsource(item)
    for item in (Tables, levels, time_use, route_report, cost_parts, reconciled)
)
