"""Independent check of a solver result against every constraint of its config.

Finding the best routes is NP-hard, but checking a given answer is not. This module
recomputes distances, loads and times from the documented semantics (backend/README.md)
instead of reusing the generated solver, so one bug can't hide in both.
"""

from __future__ import annotations

import math
from collections import Counter
from itertools import pairwise
from typing import TYPE_CHECKING, Any

from app.models import EARTH_RADIUS_M, RoutingConfig

if TYPE_CHECKING:
    from collections.abc import Callable

Data = dict[str, Any]


def assert_feasible(cfg: Data, result: Data) -> None:
    """Fail with every broken constraint if `result` is a success that doesn't fit `cfg`."""
    if result["status"] != "success":
        return
    found = violations(RoutingConfig.model_validate(cfg).model_dump(mode="json"), result)
    assert not found, "\n".join(found)


def violations(cfg: Data, result: Data) -> list[str]:
    """Each way a success `result` breaks `cfg`, a validated config dumped with its defaults."""
    return _Check(cfg, result).run()


def distance_matrix(cfg: Data) -> tuple[list[list[int]], float]:
    """Arc distances in solver units (scaled, rounded) and the scale used (1 for a matrix)."""
    metric = cfg.get("distance_metric", "euclidean")
    if metric == "matrix":
        return cfg["distance_matrix"], 1.0
    measure = _haversine if metric == "haversine" else _euclidean
    scale = cfg.get("distance_scale", 1.0)
    points = cfg["locations"]
    return [[round(measure(a, b) * scale) for b in points] for a in points], scale


def travel_time(
    cfg: Data, dist: list[list[int]], scale: float, vehicle: Data
) -> Callable[[int, int], int]:
    """A vehicle's travel time between nodes: the time matrix, else unscaled distance / speed."""
    if matrix := cfg.get("time_matrix"):
        return lambda a, b: matrix[a][b]
    speed = vehicle.get("speed") or cfg.get("speed") or 1.0
    return lambda a, b: round(dist[a][b] / scale / speed)


def _euclidean(a: Data, b: Data) -> float:
    return math.hypot(a["x"] - b["x"], a["y"] - b["y"])


def _haversine(a: Data, b: Data) -> float:
    lat_a, lat_b = math.radians(a["y"]), math.radians(b["y"])
    dlon = math.radians(b["x"] - a["x"])
    h = (
        math.sin((lat_b - lat_a) / 2) ** 2
        + math.cos(lat_a) * math.cos(lat_b) * math.sin(dlon / 2) ** 2
    )
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(h)))


class _Check:
    def __init__(self, cfg: Data, result: Data) -> None:
        self.cfg, self.result = cfg, result
        self.found: list[str] = []
        self.locations, self.vehicles = cfg["locations"], cfg["vehicles"]
        self.routes = result["routes"]
        depot = cfg["depot_index"]
        self.starts = [
            depot if v["start_index"] is None else v["start_index"] for v in self.vehicles
        ]
        self.ends = [depot if v["end_index"] is None else v["end_index"] for v in self.vehicles]
        self.depots = set(self.starts) | set(self.ends)
        self.dist, self.scale = distance_matrix(cfg)
        self.limits = cfg["constraints"]
        self.weights = cfg["objective"]["weights"] or {}
        self.penalties = {p["node"]: p["penalty"] for p in cfg["penalties"] or []}
        self.dropped = set(result["dropped_nodes"])
        self.visits: Counter[int] = Counter()
        self.stop_at: dict[int, tuple[int, int]] = {}  # node -> (vehicle, position)

    def fail(self, message: str) -> None:
        self.found.append(message)

    def run(self) -> list[str]:
        if len(self.routes) != len(self.vehicles):
            return [f"routes: {len(self.routes)} routes for {len(self.vehicles)} vehicles"]
        self.check_routes()
        self.check_visits()
        self.check_pairs()
        self.check_loads()
        self.check_times()
        self.check_distance_limits()
        self.check_skills()
        self.check_objective()
        return self.found

    def check_routes(self) -> None:
        for k, route in enumerate(self.routes):
            nodes = route["nodes"]
            if (route["vehicle_index"], route["vehicle_id"]) != (k, self.vehicles[k]["id"]):
                self.fail(f"route ids: route {k} is labelled {route['vehicle_index']}")
            if (nodes[0], nodes[-1]) != (self.starts[k], self.ends[k]):
                self.fail(f"start/end: vehicle {k} runs {nodes}")
            if route["used"] != (len(nodes) > 2):
                self.fail(f"used flag: vehicle {k} has used={route['used']} for {nodes}")
            for position, node in enumerate(nodes[1:-1], 1):
                if node in self.depots:
                    self.fail(f"depot visited: vehicle {k} stops at start/end node {node}")
                self.visits[node] += 1
                self.stop_at[node] = (k, position)
            length = sum(self.dist[a][b] for a, b in pairwise(nodes)) if route["used"] else 0
            if route["distance"] != length:
                self.fail(
                    f"route distance: vehicle {k} reports {route['distance']}, arcs add up to {length}"
                )
        total = sum(route["distance"] for route in self.routes)
        if self.result["total_distance"] != total:
            self.fail(
                f"total distance: {self.result['total_distance']} reported, routes add up to {total}"
            )

    def check_visits(self) -> None:
        for node in range(len(self.locations)):
            visits, dropped = self.visits[node], node in self.dropped
            if node in self.depots:
                if dropped:
                    self.fail(f"dropped: start/end node {node} is listed as dropped")
            elif visits > 1:
                self.fail(f"visited twice: node {node} is served {visits} times")
            elif visits and dropped:
                self.fail(f"dropped: node {node} is both served and dropped")
            elif not visits and not dropped:
                self.fail(f"missing: node {node} is neither served nor dropped")
            elif dropped and node not in self.penalties and not self.cfg["allow_partial_solution"]:
                self.fail(f"dropped: node {node} is not optional")

    def check_pairs(self) -> None:
        for pair in self.cfg["pickups_deliveries"] or []:
            pickup, delivery = pair["pickup"], pair["delivery"]
            if (pickup in self.dropped) != (delivery in self.dropped):
                self.fail(f"pair: only one of pickup {pickup} and delivery {delivery} is dropped")
            elif pickup in self.stop_at and delivery in self.stop_at:
                (by, at), (by_delivery, at_delivery) = self.stop_at[pickup], self.stop_at[delivery]
                if by != by_delivery:
                    self.fail(
                        f"pair: pickup {pickup} and delivery {delivery} are on different vehicles"
                    )
                elif at > at_delivery:
                    self.fail(f"pair: delivery {delivery} comes before pickup {pickup}")

    def check_loads(self) -> None:
        if self.limits["capacity"]:
            pairs = self.cfg["pickups_deliveries"]
            change = (
                self.pair_loads(pairs) if pairs else [loc["demand"] or 0 for loc in self.locations]
            )
            unlimited = sum(c for c in change if c > 0)
            capacities = [
                unlimited if v["capacity"] is None else v["capacity"] for v in self.vehicles
            ]
            self.check_running_total("capacity", change, capacities)
        if resources := self.cfg["resources"]:
            self.check_running_total("resource", resources["usage"], resources["capacities"])

    def pair_loads(self, pairs: list[Data]) -> list[int]:
        """Pickups load the pair's larger demand and deliveries unload it."""
        change = [0] * len(self.locations)
        for pair in pairs:
            load = max(self.locations[pair[end]]["demand"] or 0 for end in ("pickup", "delivery"))
            change[pair["pickup"]], change[pair["delivery"]] = load, -load
        return change

    def check_running_total(self, name: str, change: list[int], limits: list[int]) -> None:
        """What a vehicle holds after each stop (a stop's change applies as it leaves) stays in [0, limit]."""
        for k, route in enumerate(self.routes):
            held = 0
            for node in route["nodes"][:-1]:
                held += change[node]
                if not 0 <= held <= limits[k]:
                    self.fail(
                        f"{name}: vehicle {k} holds {held} after node {node}, limit {limits[k]}"
                    )
                    break

    def has_time_dimension(self) -> bool:
        """Whether any block adds a Time dimension (see app/generator/blocks)."""
        return bool(
            self.limits["time_windows"]
            or self.limits["max_route_time"]
            or any(v["max_route_time"] for v in self.vehicles)
            or self.weights.get("total_time")
            or any(
                loc["loading_slots"] is not None and (loc["loading_time"] or loc["unloading_time"])
                for loc in self.locations
            )
        )

    def check_times(self) -> None:
        if not any(route.get("arrival_times") for route in self.routes):
            if self.has_time_dimension():
                self.fail("arrival times: missing although the model has a Time dimension")
            return
        service, unloading = [], []
        for node, loc in enumerate(self.locations):
            at_depot = node in self.depots
            service.append(
                (loc["service_time"] or 0) + ((loc["loading_time"] or 0) if at_depot else 0)
            )
            unloading.append((loc["unloading_time"] or 0) if at_depot else 0)
        soft_windows = bool(self.weights.get("tardiness"))
        complete = True
        for k, route in enumerate(self.routes):
            nodes, times = route["nodes"], route.get("arrival_times") or []
            if len(times) != len(nodes):
                self.fail(f"arrival times: vehicle {k} has {len(times)} for {len(nodes)} nodes")
                complete = False
                continue
            travel = travel_time(self.cfg, self.dist, self.scale, self.vehicles[k])
            for (a, at_a), (b, at_b) in pairwise(zip(nodes, times, strict=True)):
                earliest = at_a + service[a] + travel(a, b) + unloading[b]
                if at_b < earliest:
                    self.fail(
                        f"travel time: vehicle {k} reaches node {b} at {at_b}, {earliest} at the earliest"
                    )
            if self.limits["time_windows"]:
                for node, at in zip(nodes, times, strict=True):
                    window = self.locations[node]["time_window"]
                    if window and (at < window[0] or (at > window[1] and not soft_windows)):
                        self.fail(
                            f"time window: vehicle {k} is at node {node} at {at}, window {window}"
                        )
            limit = self.route_time_limit(self.vehicles[k])
            if limit and times[-1] - times[0] > limit:
                self.fail(
                    f"max route time: vehicle {k} takes {times[-1] - times[0]}, limit {limit}"
                )
        if complete:
            self.check_loading_slots()

    def route_time_limit(self, vehicle: Data) -> int:
        """A vehicle's own limit overrides the global one; 0 or none means no limit."""
        own = vehicle["max_route_time"]
        return (self.limits["max_route_time"] if own is None else own) or 0

    def check_loading_slots(self) -> None:
        """At most loading_slots used vehicles load or unload at a depot at the same time."""
        for depot in self.depots:
            loc = self.locations[depot]
            if loc["loading_slots"] is None:
                continue
            loading, unloading = loc["loading_time"] or 0, loc["unloading_time"] or 0
            busy = []
            for k, route in enumerate(self.routes):
                times = route["arrival_times"]
                if route["used"] and self.starts[k] == depot and loading:
                    busy.append((times[0], times[0] + loading))
                if route["used"] and self.ends[k] == depot and unloading:
                    busy.append((times[-1] - unloading, times[-1]))
            for begin, _ in busy:
                at_once = sum(start <= begin < end for start, end in busy)
                if at_once > loc["loading_slots"]:
                    self.fail(f"loading slots: {at_once} vehicles at depot {depot} at {begin}")
                    break

    def check_distance_limits(self) -> None:
        for k, route in enumerate(self.routes):
            own = self.vehicles[k]["max_route_distance"]
            limit = self.limits["max_route_distance"] if own is None else own
            if limit and route["distance"] > round(limit * self.scale):
                self.fail(
                    f"max route distance: vehicle {k} drives {route['distance']}, limit {limit}"
                )

    def check_skills(self) -> None:
        for node, (k, _) in self.stop_at.items():
            loc, vehicle = self.locations[node], self.vehicles[k]
            missing = set(loc["skills"] or []) - set(vehicle["skills"] or [])
            allowed = loc["allowed_vehicle_ids"]
            if missing or (allowed and vehicle["id"] not in allowed):
                self.fail(f"skills: vehicle {vehicle['id']} may not serve node {node}")

    def check_objective(self) -> None:
        """Recompute the objective when it is only arc, vehicle and drop costs.

        Time-based costs depend on when the solver schedules each stop, and partial
        solutions drop stops at an internal penalty, so those objectives are skipped.
        """
        if {name for name, weight in self.weights.items() if weight} - {
            "distance",
            "vehicles_used",
            "fixed_costs",
        }:
            return
        if self.cfg["allow_partial_solution"] and self.dropped - set(self.penalties):
            return
        per_distance = self.weights.get("distance", 0.0 if self.weights else 1.0)
        per_vehicle = self.weights.get("vehicles_used", 0.0)
        per_fixed_cost = self.weights.get("fixed_costs", 0.0)
        cost = sum(self.penalties.get(node, 0) for node in self.dropped)
        for k, route in enumerate(self.routes):
            if route["used"]:
                cost += sum(
                    round(self.dist[a][b] * per_distance) for a, b in pairwise(route["nodes"])
                )
                cost += round(per_vehicle + per_fixed_cost * (self.vehicles[k]["fixed_cost"] or 0))
        if self.result["objective"] != cost:
            self.fail(f"objective: {self.result['objective']} reported, costs add up to {cost}")
