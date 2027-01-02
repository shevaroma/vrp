"""Checks solver results against every constraint, independently of the generated solver."""

from __future__ import annotations

import math
from collections import Counter
from itertools import pairwise, permutations
from typing import TYPE_CHECKING, Any

from app.models import EARTH_RADIUS_M, RoutingConfig

if TYPE_CHECKING:
    from collections.abc import Callable

Data = dict[str, Any]


def assert_feasible(cfg: Data, result: Data) -> None:
    if result["status"] != "success":
        return
    full_cfg = RoutingConfig.model_validate(cfg).model_dump(mode="json")
    found = violations(full_cfg, result) + wrong_explanations(full_cfg, result)
    assert not found, "\n".join(found)


def violations(cfg: Data, result: Data) -> list[str]:
    """How `result` breaks `cfg`, which must be validated and dumped with its defaults."""
    return _Check(cfg, result).run()


def wrong_explanations(cfg: Data, result: Data) -> list[str]:
    """Where the time use, the limits or the costs of `result` don't match its routes."""
    return _Check(cfg, result).explanations()


def distance_matrix(cfg: Data) -> tuple[list[list[int]], float]:
    if cfg.get("distance_metric") == "matrix":
        return cfg["distance_matrix"], 1.0
    length, scale = _length(cfg), cfg.get("distance_scale", 1.0)
    nodes = range(len(cfg["locations"]))
    return [[round(length(a, b) * scale) for b in nodes] for a in nodes], scale


def _length(cfg: Data) -> Callable[[int, int], float]:
    """Exact distance between two nodes, before scaling and rounding."""
    metric = cfg.get("distance_metric", "euclidean")
    if metric == "matrix":
        return lambda a, b: cfg["distance_matrix"][a][b]
    measure, points = _haversine if metric == "haversine" else _euclidean, cfg["locations"]
    return lambda a, b: measure(points[a], points[b])


def travel_time(cfg: Data, vehicle: Data) -> Callable[[int, int], int]:
    if matrix := cfg.get("time_matrix"):
        return lambda a, b: matrix[a][b]
    speed = vehicle.get("speed") or cfg.get("speed") or 1.0
    length = _length(cfg)
    return lambda a, b: round(length(a, b) / speed)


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
    """Works with nodes: positions in `locations`."""

    def __init__(self, cfg: Data, result: Data) -> None:
        self.cfg, self.result = cfg, result
        self.found: list[str] = []
        self.locations, self.vehicles = cfg["locations"], cfg["vehicles"]
        node_of = {loc["id"]: node for node, loc in enumerate(self.locations)}
        self.routes = [
            {**route, "nodes": [node_of[i] for i in route["location_ids"]]}
            for route in result["routes"]
        ]
        depot = 0 if cfg["depot_id"] is None else node_of[cfg["depot_id"]]
        self.starts = [node_of.get(v["start_id"], depot) for v in self.vehicles]
        self.ends = [node_of.get(v["end_id"], depot) for v in self.vehicles]
        self.depots = set(self.starts) | set(self.ends)
        # A depot that no vehicle uses is left out.
        self.left_out = set() if cfg["depot_id"] is None else {depot} - self.depots
        self.dist, self.scale = distance_matrix(cfg)
        self.limits = cfg["constraints"]
        self.weights = cfg["objective"]["weights"] or {}
        self.penalties = {node_of[p["location_id"]]: p["penalty"] for p in cfg["penalties"] or []}
        self.pairs = [
            (node_of[pair["pickup_id"]], node_of[pair["delivery_id"]])
            for pair in cfg["pickups_deliveries"] or []
        ]
        self.longest_rides = [pair["max_ride_time"] for pair in cfg["pickups_deliveries"] or []]
        for pair in self.pairs:
            if self.penalties.keys() & set(pair):
                for node in pair:
                    self.penalties.setdefault(node, 0)
        self.dropped = {node_of[i] for i in result["dropped_location_ids"]}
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
        self.check_goods()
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
        for node in self.left_out:
            if self.visits[node] or node in self.dropped:
                self.fail(f"unused depot: node {node} is served or dropped")
        for node in set(range(len(self.locations))) - self.left_out:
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
        for pickup, delivery in self.pairs:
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
        if self.limits["last_in_first_out"]:
            self.check_loading_order()

    def check_loading_order(self) -> None:
        pickup_of = {delivery: pickup for pickup, delivery in self.pairs}
        for k, route in enumerate(self.routes):
            on_board: list[int] = []
            for node in route["nodes"][1:-1]:
                if node in pickup_of.values():
                    on_board.append(node)
                elif node in pickup_of and (not on_board or on_board.pop() != pickup_of[node]):
                    self.fail(f"loading order: vehicle {k} can't reach the goods for {node}")
                    break

    def check_loads(self) -> None:
        if self.limits["capacity"]:
            change = (
                self.pair_loads()
                if self.pairs
                else [
                    0 if node in self.depots else loc["demand"] or 0
                    for node, loc in enumerate(self.locations)
                ]
            )
            unlimited = sum(c for c in change if c > 0)
            capacities = [
                unlimited if v["capacity"] is None else v["capacity"] for v in self.vehicles
            ]
            self.check_running_total("capacity", change, capacities)
        if resources := self.cfg["resources"]:
            self.check_running_total(
                "resource", resources["usage"], resources["capacities"], refills=True
            )

    def pair_loads(self) -> list[int]:
        change = [0] * len(self.locations)
        for pickup, delivery in self.pairs:
            load = max(self.locations[node]["demand"] or 0 for node in (pickup, delivery))
            change[pickup], change[delivery] = load, -load
        return change

    def check_running_total(
        self, name: str, change: list[int], limits: list[int], refills: bool = False
    ) -> None:
        """A stop's change counts once the vehicle leaves it, so the end node's never does."""
        for k, route in enumerate(self.routes):
            if not route["used"]:
                continue  # an idle vehicle meets every limit
            held = 0
            for node in route["nodes"][:-1]:
                held += change[node]
                if refills:
                    held = max(held, 0)  # a refill gives back at most what was used
                if not 0 <= held <= limits[k]:
                    self.fail(
                        f"{name}: vehicle {k} holds {held} after node {node}, limit {limits[k]}"
                    )
                    break

    def has_time_dimension(self) -> bool:
        has_time_data = (
            self.cfg["time_matrix"]
            or any(item["speed"] for item in (self.cfg, *self.vehicles))
            or any(
                loc["service_time"]
                or (node in self.depots and (loc["loading_time"] or loc["unloading_time"]))
                for node, loc in enumerate(self.locations)
                if node not in self.left_out
            )
        )
        return bool(
            (self.weights.get("minimize_max_route") and has_time_data)
            or self.limits["time_windows"]
            or self.limits["max_route_time"]
            or any(
                v["max_route_time"] or v["breaks"] or v["break_after"] or v["overtime"]
                for v in self.vehicles
            )
            or any(self.longest_rides)
            or self.weights.get("total_time")
            or any(
                loc["loading_slots"] is not None and (loc["loading_time"] or loc["unloading_time"])
                for loc in (self.locations[node] for node in self.depots)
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
            travel = travel_time(self.cfg, self.vehicles[k])
            breaks = [(item["start"], item["duration"]) for item in route.get("breaks") or []]
            free = []  # when breaks may be taken: between two visits
            for (a, at_a), (b, at_b) in pairwise(zip(nodes, times, strict=True)):
                leave, arrive = at_a + service[a], at_b - unloading[b]
                free.append((leave, arrive))
                resting = sum(length for start, length in breaks if leave <= start < arrive)
                earliest = at_a + service[a] + travel(a, b) + unloading[b] + resting
                if at_b < earliest:
                    self.fail(
                        f"travel time: vehicle {k} reaches node {b} at {at_b}, {earliest} at the earliest"
                    )
            if not route["used"]:
                continue
            if self.limits["time_windows"]:
                for node, at in zip(nodes, times, strict=True):
                    window = self.locations[node]["time_window"]
                    if window and (at < window[0] or (at > window[1] and not soft_windows)):
                        self.fail(
                            f"time window: vehicle {k} is at node {node} at {at}, window {window}"
                        )
            self.check_breaks(k, breaks, free, times)
            self.check_work(k, breaks, times)
            self.check_rides(k, dict(zip(nodes, times, strict=True)), service)
            limit = self.route_time_limit(self.vehicles[k])
            if limit and times[-1] - times[0] > limit:
                self.fail(
                    f"max route time: vehicle {k} takes {times[-1] - times[0]}, limit {limit}"
                )
        for k, route in enumerate(self.routes):
            if self.overtime(k) != (route.get("overtime") or 0):
                self.fail(f"overtime: vehicle {k} reports {route.get('overtime')}")
        if complete:
            self.check_loading_slots()

    def overtime(self, k: int) -> int:
        limit, times = self.vehicles[k]["overtime"], self.routes[k].get("arrival_times")
        if not limit or not times or not self.routes[k]["used"]:
            return 0
        return max(0, times[-1] - times[0] - limit["after"])

    def check_work(self, k: int, taken: list[tuple[int, int]], times: list[int]) -> None:
        """No stretch of work without a break is too long."""
        if not (rule := self.vehicles[k]["break_after"]):
            return
        since = times[0]
        for start, length in [*taken, (times[-1], 0)]:
            if start - since > rule["work_time"]:
                self.fail(f"break after work: vehicle {k} works from {since} to {start}")
            since = start + length

    def check_rides(self, k: int, at: dict[int, int], service: list[int]) -> None:
        for (pickup, delivery), limit in zip(self.pairs, self.longest_rides, strict=True):
            if limit and pickup in at and delivery in at:
                ride = at[delivery] - at[pickup] - service[pickup]
                if ride > limit:
                    self.fail(
                        f"ride time: vehicle {k} takes {ride} from {pickup} to {delivery}, "
                        f"limit {limit}"
                    )

    def check_breaks(
        self, k: int, taken: list[tuple[int, int]], free: list[tuple[int, int]], times: list[int]
    ) -> None:
        for start, length in taken:
            if not any(leave <= start and start + length <= arrive for leave, arrive in free):
                self.fail(f"break: vehicle {k} is busy during its break at {start}")
        if any(a + length > b for (a, length), (b, _) in pairwise(taken)):
            self.fail(f"break: vehicle {k} takes two breaks at once: {taken}")
        planned = [
            (item["duration"], *item["time_window"]) for item in self.vehicles[k]["breaks"] or []
        ]
        if rule := self.vehicles[k]["break_after"]:  # its breaks have no planned time
            if any(length != rule["duration"] for _, length in taken):
                self.fail(f"break: vehicle {k} takes {taken} instead of {rule}")
        elif not any(
            self.breaks_match(list(order), taken, times) for order in permutations(planned)
        ):
            self.fail(f"break: vehicle {k} takes {taken} instead of {planned}")

    def breaks_match(
        self, planned: list[tuple[int, int, int]], taken: list[tuple[int, int]], times: list[int]
    ) -> bool:
        """Whether the breaks, in this order, fit before the route, as taken, and after it."""
        for before in range(len(planned) - len(taken) + 1):
            now, fits = 0, True
            for position, (length, earliest, latest) in enumerate(planned):
                on_the_way = before <= position < before + len(taken)
                if on_the_way:
                    start, taken_length = taken[position - before]
                    fits &= length == taken_length and earliest <= start
                else:
                    start = max(now, earliest, times[-1] if position >= before else 0)
                    fits &= position >= before or start + length <= times[0]
                fits &= start <= latest
                now = start + length
            if fits:
                return True
        return False

    def route_time_limit(self, vehicle: Data) -> int:
        own = vehicle["max_route_time"]
        return (self.limits["max_route_time"] if own is None else own) or 0

    def check_loading_slots(self) -> None:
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
            if limit and route["distance"] > math.floor(limit * self.scale + 1e-6):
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

    def check_goods(self) -> None:
        for k, route in enumerate(self.routes):
            on_board = {self.locations[node]["goods"] for node in route["nodes"][1:-1]}
            for kinds in self.cfg["keep_apart"] or []:
                if on_board >= set(kinds):
                    self.fail(f"goods: vehicle {k} carries {' and '.join(kinds)}")

    def route_length(self, route: Data) -> int:
        """Duration when times are modeled, else distance."""
        if not route["used"]:
            return 0
        times = route.get("arrival_times")
        return times[-1] - times[0] if times else route["distance"]

    def costs(self) -> dict[str, tuple[float, float]]:
        """What each goal counts, and its cost after `distance_scale`."""
        weights, timed = self.weights, self.has_time_dimension()
        used = [k for k, route in enumerate(self.routes) if route["used"]]
        fixed = sum(self.vehicles[k]["fixed_cost"] or 0 for k in used)
        overtimes = [(self.overtime(k), v["overtime"]) for k, v in enumerate(self.vehicles)]
        late = sum(map(self.late, used))
        longest = max(map(self.route_length, self.routes))
        skipped = [self.penalties[node] for node in self.dropped if node in self.penalties]
        amounts = {
            "vehicles_used": len(used),
            "fixed_costs": fixed,
            "total_time": sum(self.route_length(self.routes[k]) for k in used) if timed else 0,
            "tardiness": late,
            "resource_usage": sum(self.resources_left(k) for k in used),
            "minimize_max_route": longest,
        }
        found = {
            name: (amount, amount * weights[name] * self.scale)
            for name, amount in amounts.items()
            if weights.get(name)
        }
        if weights.get("distance") or not any(weights.values()):
            total = self.result["total_distance"]
            found["distance"] = (total, total * (weights.get("distance") or 1))
        if found.get("minimize_max_route") and not timed:  # distances are scaled already
            found["minimize_max_route"] = (longest, longest * weights["minimize_max_route"])
        if any(rule for _, rule in overtimes):
            paid = sum(time * rule["cost"] for time, rule in overtimes if rule)
            found["overtime"] = (sum(time for time, _ in overtimes), paid * self.scale)
        if self.penalties:
            found["penalties"] = (len(skipped), sum(skipped) * self.scale)
        return found

    def late(self, k: int) -> int:
        nodes, times = self.routes[k]["nodes"], self.routes[k].get("arrival_times") or []
        windows = [self.locations[node]["time_window"] for node in nodes]
        return sum(
            max(0, at - window[1])
            for at, window in zip(times, windows, strict=False)
            if window and self.weights.get("tardiness")
        )

    def resources_left(self, k: int) -> int:
        usage, left = (self.cfg["resources"] or {}).get("usage"), 0
        for node in self.routes[k]["nodes"][:-1] if usage else []:
            left = max(0, left + usage[node])
        return left

    def check_objective(self) -> None:
        cost = sum(cost for _, cost in self.costs().values())
        if abs(self.result["objective"] - cost) > 0.51:
            self.fail(f"objective: {self.result['objective']} reported, costs add up to {cost:g}")

    def explanations(self) -> list[str]:
        self.check_cost_parts()
        for k, route in enumerate(self.routes):
            if route["used"]:
                self.check_time_use(k, route)
                self.check_limits(k, route)
        return self.found

    def check_cost_parts(self) -> None:
        expected = self.costs()
        if self.result["costs"] is None:
            self.fail("costs: missing")
            return
        reported = {part["name"]: part for part in self.result["costs"]}
        if reported.keys() != expected.keys():
            self.fail(f"costs: {sorted(reported)} reported, {sorted(expected)} count")
            return
        for name, (amount, cost) in expected.items():
            part = reported[name]
            if abs(part["amount"] - amount) > 1e-6 or abs(part["cost"] - cost) > 0.01:
                self.fail(f"costs: {part} reported, {name} is {amount:g} and costs {cost:g}")

    def check_time_use(self, k: int, route: Data) -> None:
        if not (times := route.get("arrival_times")):
            return
        nodes, use = route["nodes"], route["time_use"]
        travel = travel_time(self.cfg, self.vehicles[k])
        first, last = self.locations[nodes[0]], self.locations[nodes[-1]]
        expected = {
            "driving": sum(travel(a, b) for a, b in pairwise(nodes)),
            "service": sum(self.locations[node]["service_time"] or 0 for node in nodes[:-1]),
            "loading": (first["loading_time"] or 0) + (last["unloading_time"] or 0),
            "breaks": sum(item["duration"] for item in route.get("breaks") or []),
        }
        expected["waiting"] = times[-1] - times[0] - sum(expected.values())
        if use != expected or expected["waiting"] < 0:
            self.fail(f"time use: vehicle {k} reports {use}, its route has {expected}")
        if (route.get("late") or 0) != self.late(k):
            self.fail(f"lateness: vehicle {k} reports {route.get('late')}, not {self.late(k)}")

    def check_limits(self, k: int, route: Data) -> None:
        vehicle, expected = self.vehicles[k], {}
        if self.limits["capacity"]:
            change = (
                self.pair_loads() if self.pairs else [loc["demand"] or 0 for loc in self.locations]
            )
            stops = route["nodes"][1:-1]
            on_board = [sum(change[node] for node in stops[:end]) for end in range(len(stops) + 1)]
            expected["capacity"] = (max(on_board), vehicle["capacity"])
        if resources := self.cfg["resources"]:
            held = peak = 0
            for node in route["nodes"][:-1]:
                held = max(0, held + resources["usage"][node])
                peak = max(peak, held)
            expected["resource"] = (peak, resources["capacities"][k])
        own = vehicle["max_route_distance"]
        if limit := self.limits["max_route_distance"] if own is None else own:
            expected["max_route_distance"] = (
                route["distance"],
                min(math.floor(limit * self.scale + 1e-6), 2**53),  # longer than any route
            )
        if limit := self.route_time_limit(vehicle):
            expected["max_route_time"] = (self.route_length(route), limit)
        reported = {item["name"]: (item["used"], item["limit"]) for item in route["limits"]}
        if reported != expected:
            self.fail(f"limits: vehicle {k} reports {reported}, its route has {expected}")
