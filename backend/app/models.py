import itertools
import math
from enum import StrEnum
from typing import Annotated, Any, Literal, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    PositiveFloat,
    PositiveInt,
    field_validator,
    model_validator,
)

from app.generator.road_tables import MAX_ROAD_LOCATIONS


class ObjectiveName(StrEnum):
    DISTANCE = "distance"
    VEHICLES_USED = "vehicles_used"
    FIXED_COSTS = "fixed_costs"
    TOTAL_TIME = "total_time"
    TARDINESS = "tardiness"
    RESOURCE_USAGE = "resource_usage"
    MINIMIZE_MAX_ROUTE = "minimize_max_route"


# OR-Tools takes these as integer coefficients.
_INTEGER_WEIGHTS = {
    "vehicles_used",
    "total_time",
    "tardiness",
    "resource_usage",
    "minimize_max_route",
}
_RESERVED_DIMENSIONS = {"Time", "Distance", "Capacity", "Load", "Route duration"}


# EVALUATOR_STRATEGY and SWEEP are left out: they need extra setup.
class FirstSolutionStrategy(StrEnum):
    AUTOMATIC = "AUTOMATIC"
    PATH_CHEAPEST_ARC = "PATH_CHEAPEST_ARC"
    PATH_MOST_CONSTRAINED_ARC = "PATH_MOST_CONSTRAINED_ARC"
    SAVINGS = "SAVINGS"
    PARALLEL_SAVINGS = "PARALLEL_SAVINGS"
    CHRISTOFIDES = "CHRISTOFIDES"
    ALL_UNPERFORMED = "ALL_UNPERFORMED"
    BEST_INSERTION = "BEST_INSERTION"
    PARALLEL_CHEAPEST_INSERTION = "PARALLEL_CHEAPEST_INSERTION"
    SEQUENTIAL_CHEAPEST_INSERTION = "SEQUENTIAL_CHEAPEST_INSERTION"
    LOCAL_CHEAPEST_INSERTION = "LOCAL_CHEAPEST_INSERTION"
    LOCAL_CHEAPEST_COST_INSERTION = "LOCAL_CHEAPEST_COST_INSERTION"
    GLOBAL_CHEAPEST_ARC = "GLOBAL_CHEAPEST_ARC"
    LOCAL_CHEAPEST_ARC = "LOCAL_CHEAPEST_ARC"
    FIRST_UNBOUND_MIN_VALUE = "FIRST_UNBOUND_MIN_VALUE"


class LocalSearchMetaheuristic(StrEnum):
    AUTOMATIC = "AUTOMATIC"
    GREEDY_DESCENT = "GREEDY_DESCENT"
    GUIDED_LOCAL_SEARCH = "GUIDED_LOCAL_SEARCH"
    SIMULATED_ANNEALING = "SIMULATED_ANNEALING"
    TABU_SEARCH = "TABU_SEARCH"
    GENERIC_TABU_SEARCH = "GENERIC_TABU_SEARCH"


_SELF_STOPPING_METAHEURISTICS = {
    LocalSearchMetaheuristic.AUTOMATIC,
    LocalSearchMetaheuristic.GREEDY_DESCENT,
}


MAX_LOCATIONS = 10_000
MAX_VEHICLES = 1_000
MAX_TIME_LIMIT_SECONDS = 3_600
MAX_NUMBER = 2**53 - 1  # the largest integer every JSON client represents exactly
MAX_TOTAL = 2**62  # keeps sums within the solver's int64

Quantity = Annotated[int, Field(ge=0, le=MAX_NUMBER)]
Coordinate = Annotated[float, Field(ge=-MAX_NUMBER, le=MAX_NUMBER)]


def _ordered(window: tuple[int, int]) -> tuple[int, int]:
    if window[0] > window[1]:
        raise ValueError("time_window start must be <= end")
    return window


TimeWindow = Annotated[tuple[Quantity, Quantity], AfterValidator(_ordered)]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Constraints(_Model):
    capacity: bool = False
    time_windows: bool = False
    max_route_distance: float | None = Field(default=None, ge=0, description="0 or null = no limit")
    max_route_time: Quantity | None = Field(default=None, description="0 or null = no limit")


class DistanceMetric(StrEnum):
    EUCLIDEAN = "euclidean"
    HAVERSINE = "haversine"  # x = longitude, y = latitude in degrees; meters
    ROADS = "roads"  # longitude/latitude as well; meters by road, from OSRM
    MATRIX = "matrix"


_REAL_COORDINATES = {DistanceMetric.HAVERSINE, DistanceMetric.ROADS}


class TravelBy(StrEnum):
    CAR = "car"
    BIKE = "bike"
    FOOT = "foot"


class TimeUnit(StrEnum):
    SECONDS = "seconds"
    MINUTES = "minutes"
    HOURS = "hours"


class RoadOptions(_Model):
    travel_by: TravelBy = TravelBy.CAR
    time_unit: TimeUnit | None = Field(
        default=None, description="Unit of every time in the configuration; needed to use times."
    )


EARTH_RADIUS_M = 6_371_008.8  # mean Earth radius, same as the generated script


def haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    """Great-circle distance in meters between (longitude, latitude) points in degrees."""
    lat1, lat2 = math.radians(a[1]), math.radians(b[1])
    dlat, dlon = lat2 - lat1, math.radians(b[0] - a[0])
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(h)))


def _on_sphere(lon: float, lat: float) -> tuple[float, ...]:
    """3D position in meters; straight lines are never longer than great circles."""
    lam, phi = math.radians(lon), math.radians(lat)
    unit = (math.cos(phi) * math.cos(lam), math.cos(phi) * math.sin(lam), math.sin(phi))
    return tuple(EARTH_RADIUS_M * value for value in unit)


class Location(_Model):
    id: int
    name: str | None = Field(default=None, description="Shown instead of the `id`.")
    x: Coordinate | None = None
    y: Coordinate | None = None
    demand: Quantity | None = 0
    service_time: Quantity | None = 0
    time_window: TimeWindow | None = None
    skills: list[str] | None = None
    goods: str | None = Field(
        default=None, description="Kind of goods, for `keep_apart`; without effect at a depot."
    )
    allowed_vehicle_ids: list[int] | None = Field(
        default=None, description="Vehicle `id` values allowed to serve this location."
    )
    loading_slots: PositiveInt | None = Field(
        default=None,
        description="Max vehicles loading/unloading at this depot at the same time.",
    )
    loading_time: Quantity | None = Field(
        default=None,
        description="Loading time at the start of each route departing this depot.",
    )
    unloading_time: Quantity | None = Field(
        default=None,
        description="Unloading time at the end of each route returning to this depot.",
    )

    def label(self) -> str:
        return f"location {self.id} ({self.name})" if self.name else f"location {self.id}"


class Objective(_Model):
    weights: dict[ObjectiveName, Annotated[float, Field(ge=0, le=MAX_NUMBER)]] | None = Field(
        default_factory=lambda: {ObjectiveName.DISTANCE: 1.0}
    )

    @field_validator("weights")
    def integer_weights(cls, value: dict[str, float] | None) -> dict[str, float] | None:
        for name, weight in (value or {}).items():
            if name in _INTEGER_WEIGHTS and not float(weight).is_integer():
                raise ValueError(f"objective weight {name!r} must be a whole number")
        return value


class PenaltyNode(_Model):
    location_id: int
    penalty: PositiveInt = Field(le=MAX_NUMBER)


class PickupDeliveryPair(_Model):
    pickup_id: int
    delivery_id: int
    max_ride_time: Quantity | None = Field(
        default=None,
        description="Longest time from the end of the pickup until the delivery starts; "
        "0 or null = no limit",
    )


class ResourceConstraint(_Model):
    usage: list[Annotated[int, Field(ge=-MAX_NUMBER, le=MAX_NUMBER)]] = Field(min_length=1)
    capacities: list[Quantity] = Field(min_length=1)
    name: str | None = "Resource"

    @field_validator("name")
    def name_not_reserved(cls, value: str | None) -> str | None:
        if value in _RESERVED_DIMENSIONS:
            raise ValueError(f"resource name {value!r} is reserved; pick another name")
        return value


class SolverOptions(_Model):
    first_solution_strategy: FirstSolutionStrategy = FirstSolutionStrategy.PATH_CHEAPEST_ARC
    local_search_metaheuristic: LocalSearchMetaheuristic = Field(
        default=LocalSearchMetaheuristic.AUTOMATIC,
        description=(
            "AUTOMATIC/GREEDY_DESCENT stop at the first local optimum; the others keep "
            "improving the solution until time_limit_seconds, which they require."
        ),
    )
    time_limit_seconds: int = Field(
        default=10, ge=0, le=MAX_TIME_LIMIT_SECONDS, description="0 = no time limit"
    )
    log_search: bool = False

    @field_validator("first_solution_strategy", "local_search_metaheuristic", mode="before")
    def normalize_enum(cls, value: Any) -> Any:
        return value.strip().upper() if isinstance(value, str) else value

    @model_validator(mode="after")
    def metaheuristic_needs_time_limit(self) -> Self:
        if (
            self.local_search_metaheuristic not in _SELF_STOPPING_METAHEURISTICS
            and self.time_limit_seconds == 0
        ):
            raise ValueError(
                f"local_search_metaheuristic {self.local_search_metaheuristic.value} never "
                "stops on its own; set time_limit_seconds above 0"
            )
        return self


class DriverBreak(_Model):
    duration: int = Field(gt=0, le=MAX_NUMBER)
    time_window: TimeWindow = Field(description="Earliest and latest time to start the break.")

    def fits_with(self, other: Self) -> bool:
        """Whether one of the two can end before the other starts."""
        return (
            self.time_window[0] + self.duration <= other.time_window[1]
            or other.time_window[0] + other.duration <= self.time_window[1]
        )


class Vehicle(_Model):
    id: int
    capacity: Quantity | None = None
    start_id: int | None = Field(default=None, description="Start location; null = the depot.")
    end_id: int | None = Field(default=None, description="End location; null = the depot.")
    fixed_cost: float | None = Field(default=0.0, ge=0, le=MAX_NUMBER)
    max_route_distance: float | None = Field(default=None, ge=0, description="0 or null = no limit")
    max_route_time: Quantity | None = Field(default=None, description="0 or null = no limit")
    skills: list[str] | None = None
    speed: PositiveFloat | None = Field(
        default=None, description="Distance units per time unit; overrides the global speed."
    )
    breaks: list[DriverBreak] | None = Field(
        default=None,
        description="Breaks on the way: they interrupt driving or waiting, not the work at a stop. "
        "One that fits before the route starts or after it ends is left out.",
    )


class RoutingConfig(_Model):
    name: str = Field(default="generated_vrp", description="Used to name the generated file")
    description: str | None = Field(
        default=None, description="Written as a comment at the top of the generated script."
    )

    locations: list[Location] = Field(min_length=1, max_length=MAX_LOCATIONS)
    depot_id: int | None = Field(
        default=None,
        description="Location where vehicles start and end by default; null = the first location.",
    )
    vehicles: list[Vehicle] = Field(min_length=1, max_length=MAX_VEHICLES)

    distance_metric: DistanceMetric = DistanceMetric.EUCLIDEAN
    distance_matrix: list[list[Quantity]] | None = None
    distance_scale: float = Field(
        default=1.0,
        gt=0,
        le=MAX_NUMBER,
        description="Multiplier applied to euclidean/haversine distances, and to every cost, before rounding to integers; it changes precision, not travel times.",
    )
    speed: PositiveFloat | None = Field(
        default=None,
        description="Unscaled distance units per time unit, so travel time = distance / speed (default 1; haversine has no default when times are used).",
    )
    time_matrix: list[list[Quantity]] | None = Field(
        default=None,
        description="Travel times between locations; replaces distance / speed, and road times.",
    )
    road_options: RoadOptions | None = Field(
        default=None, description="How to travel with distance_metric='roads'."
    )

    constraints: Constraints = Constraints()
    objective: Objective = Objective()
    solver_options: SolverOptions = SolverOptions()

    pickups_deliveries: list[PickupDeliveryPair] | None = None
    keep_apart: list[tuple[str, str]] | None = Field(
        default=None, description="Pairs of `goods` that are never on the same route."
    )
    penalties: list[PenaltyNode] | None = None
    resources: ResourceConstraint | None = None

    allow_partial_solution: bool = Field(
        default=False,
        description="Allow skipping stops (at a large penalty) when not all can be served.",
    )

    @field_validator("description")
    def description_fits_a_comment(cls, value: str | None) -> str | None:
        # It becomes comments in Python source served as UTF-8.
        if value is None:
            return value
        if "\x00" in value:
            raise ValueError("description cannot contain NUL characters")
        try:
            value.encode("utf-8")
        except UnicodeEncodeError:
            raise ValueError("description cannot contain lone surrogate characters") from None
        return value

    def end_ids(self) -> set[int]:
        """Locations where a vehicle starts or ends."""
        depot = self.locations[0].id if self.depot_id is None else self.depot_id
        ends = {end for vehicle in self.vehicles for end in (vehicle.start_id, vehicle.end_id)}
        return {depot if end is None else end for end in ends}

    def depot_ids(self) -> set[int]:
        """Locations used as a vehicle start or end, and the chosen depot."""
        return self.end_ids() | (set() if self.depot_id is None else {self.depot_id})

    def _road_time_unit(self) -> TimeUnit | None:
        if self.distance_metric != DistanceMetric.ROADS or self.road_options is None:
            return None
        return self.road_options.time_unit

    def uses_time(self) -> bool:
        """Whether a setting depends on travel times."""
        weights = self.objective.weights or {}
        # The solver leaves out a chosen depot that no vehicle uses.
        unused = {self.depot_id} - self.end_ids()
        locations = [loc for loc in self.locations if loc.id not in unused]
        has_time_data = (
            self.time_matrix is not None
            or self._road_time_unit() is not None
            or any(item.speed for item in (self, *self.vehicles))
            or any(loc.service_time or loc.loading_time or loc.unloading_time for loc in locations)
        )
        return bool(
            self.constraints.time_windows
            or self.constraints.max_route_time
            or any(v.max_route_time or v.breaks for v in self.vehicles)
            or any(pair.max_ride_time for pair in self.pickups_deliveries or [])
            or weights.get("total_time")
            or (weights.get("minimize_max_route") and has_time_data)
            or any(
                loc.loading_slots and (loc.loading_time or loc.unloading_time) for loc in locations
            )
        )

    @model_validator(mode="after")
    def validate_consistency(self) -> Self:
        num_locations = len(self.locations)
        by_id = {loc.id: loc for loc in self.locations}
        if len(by_id) != num_locations:
            raise ValueError("location ids must be unique")

        def check_location(field: str, location_id: int | None) -> None:
            if location_id is not None and location_id not in by_id:
                raise ValueError(f"{field} {location_id} is not the id of any location")

        check_location("depot_id", self.depot_id)
        for vehicle in self.vehicles:
            check_location(f"vehicle {vehicle.id} start_id", vehicle.start_id)
            check_location(f"vehicle {vehicle.id} end_id", vehicle.end_id)

        vehicle_ids = {v.id for v in self.vehicles}
        if len(vehicle_ids) != len(self.vehicles):
            raise ValueError("vehicle ids must be unique")

        for vehicle in self.vehicles:
            for first, second in itertools.combinations(vehicle.breaks or [], 2):
                if not first.fits_with(second):
                    raise ValueError(
                        f"vehicle {vehicle.id} has two breaks that always overlap; "
                        "give them different times"
                    )

        def check_square(name: str, matrix: list[list[int]]) -> None:
            if len(matrix) != num_locations or any(len(row) != num_locations for row in matrix):
                raise ValueError(f"{name} must be square with size == number of locations")

        if self.distance_metric == DistanceMetric.MATRIX:
            if self.distance_matrix is None:
                raise ValueError("distance_metric='matrix' requires distance_matrix data")
            check_square("distance_matrix", self.distance_matrix)
        else:
            for loc in self.locations:
                if loc.x is None or loc.y is None:
                    raise ValueError(
                        f"{loc.label()} is missing x/y coordinates required for {self.distance_metric} distance metric"
                    )
                if self.distance_metric in _REAL_COORDINATES and not (
                    -180 <= loc.x <= 180 and -90 <= loc.y <= 90
                ):
                    raise ValueError(
                        f"{loc.label()} needs x = longitude in [-180, 180] and y = latitude in [-90, 90] for the {self.distance_metric} metric"
                    )
            if self.distance_metric == DistanceMetric.ROADS:
                self._check_roads()
            else:
                self._check_distance_precision()

        if self.time_matrix is not None:
            check_square("time_matrix", self.time_matrix)
            if self.speed is not None or any(v.speed is not None for v in self.vehicles):
                raise ValueError("use either time_matrix or speed, not both")

        has_speeds = self.speed is not None or all(v.speed is not None for v in self.vehicles)
        if (
            self.distance_metric == DistanceMetric.HAVERSINE
            and self.time_matrix is None
            and not has_speeds
            and self.uses_time()
        ):
            raise ValueError(
                "real coordinates need an average speed when times are used, e.g. 35 km/h "
                "(in JSON: speed 583, in meters per minute)"
            )

        depot_ids = self.depot_ids()

        for loc in self.locations:
            has_loading = (
                loc.loading_slots is not None
                or loc.loading_time is not None
                or loc.unloading_time is not None
            )
            if has_loading and loc.id not in depot_ids:
                raise ValueError(
                    f"{loc.label()} has loading_slots/loading_time/unloading_time but no vehicle starts or ends there"
                )
            unknown = set(loc.allowed_vehicle_ids or []) - vehicle_ids
            if unknown:
                raise ValueError(
                    f"{loc.label()} allowed_vehicle_ids reference unknown vehicle ids {sorted(unknown)}"
                )

        def check_visit(field: str, location_id: int, seen: set[int], repeated: str) -> None:
            check_location(field, location_id)
            label = by_id[location_id].label()
            if location_id in depot_ids:
                raise ValueError(f"{field}: {label} is a depot, not a stop")
            if location_id in seen:
                raise ValueError(f"{label} {repeated}")
            seen.add(location_id)

        paired: set[int] = set()
        for pair in self.pickups_deliveries or []:
            if pair.pickup_id == pair.delivery_id:
                raise ValueError("pickup_id and delivery_id must be different locations")
            repeated = "is in more than one pickup/delivery pair"
            check_visit("pickup_id", pair.pickup_id, paired, repeated)
            check_visit("delivery_id", pair.delivery_id, paired, repeated)
        if paired and self.constraints.capacity:
            for loc in self.locations:
                if loc.demand and loc.id not in paired and loc.id not in depot_ids:
                    raise ValueError(
                        f"{loc.label()} has demand but is not in a pickup/delivery pair; "
                        "capacity counts pair loads only when pickups_deliveries is set"
                    )

        for first, second in self.keep_apart or []:
            if first == second:
                raise ValueError(f"keep_apart needs two different goods, got {first!r} twice")
            for pair in self.pickups_deliveries or []:
                pickup, delivery = by_id[pair.pickup_id], by_id[pair.delivery_id]
                if {pickup.goods, delivery.goods} == {first, second}:
                    raise ValueError(
                        f"the pickup at {pickup.label()} and its delivery at {delivery.label()} "
                        "have goods that are kept apart"
                    )

        penalized: set[int] = set()
        for entry in self.penalties or []:
            check_visit(
                "penalty location_id", entry.location_id, penalized, "has more than one penalty"
            )

        if self.resources:
            usage_len = len(self.resources.usage)
            if usage_len != num_locations:
                raise ValueError(
                    f"resource usage length {usage_len} must match number of locations {num_locations}"
                )
            capacities_len = len(self.resources.capacities)
            if capacities_len != len(self.vehicles):
                raise ValueError(
                    f"resource capacities length {capacities_len} must match number of vehicles {len(self.vehicles)}"
                )

        weights = self.objective.weights or {}
        if weights.get("tardiness") and not self.constraints.time_windows:
            raise ValueError("tardiness objective requires constraints.time_windows")
        if weights.get("resource_usage") and not self.resources:
            raise ValueError("resource_usage objective requires resources")

        self._check_totals()
        return self

    def _check_roads(self) -> None:
        if len(self.locations) > MAX_ROAD_LOCATIONS:
            raise ValueError(
                f"real roads work with up to {MAX_ROAD_LOCATIONS} locations "
                f"(got {len(self.locations)}); use haversine for straight lines"
            )
        if any(item.speed is not None for item in (self, *self.vehicles)):
            raise ValueError("real roads come with their own travel times; remove speed")
        if self.time_matrix is None and self._road_time_unit() is None and self.uses_time():
            raise ValueError(
                "real roads need road_options.time_unit (seconds, minutes or hours) "
                "when times are used"
            )

    def _check_totals(self) -> None:
        scale = self.distance_scale
        if self.distance_metric == DistanceMetric.MATRIX:
            scale = 1.0
            longest = float(max(map(max, self.distance_matrix or [[0]])))
        elif self.distance_metric == DistanceMetric.HAVERSINE:
            longest = math.pi * EARTH_RADIUS_M
        elif self.distance_metric == DistanceMetric.ROADS:
            scale = 1.0
            longest = 2 * math.pi * EARTH_RADIUS_M
        else:
            xs = [loc.x or 0.0 for loc in self.locations]
            ys = [loc.y or 0.0 for loc in self.locations]
            longest = math.hypot(max(xs) - min(xs), max(ys) - min(ys))
        if self.time_matrix is not None:
            slowest = float(max(map(max, self.time_matrix)))
        else:
            slowest = longest / min(v.speed or self.speed or 1.0 for v in self.vehicles)

        weights = {name.value: value for name, value in (self.objective.weights or {}).items()}
        arcs = len(self.locations) + len(self.vehicles)
        distances = longest * arcs
        breaks = [item for vehicle in self.vehicles for item in vehicle.breaks or []]
        windows = [item.time_window for item in (*self.locations, *breaks) if item.time_window]
        times = (
            slowest * arcs
            + max((end for _, end in windows), default=0)
            + sum(item.duration for item in breaks)
            + sum(loc.service_time or 0 for loc in self.locations)
            + sum((loc.loading_time or 0) + (loc.unloading_time or 0) for loc in self.locations)
            * len(self.vehicles)
        )
        costs = (
            distances * weights.get("distance", 1.0)
            + sum(
                weights.get("vehicles_used", 0.0)
                + weights.get("fixed_costs", 0.0) * (v.fixed_cost or 0.0)
                for v in self.vehicles
            )
            + sum(entry.penalty for entry in self.penalties or [])
        )
        costs += weights.get("total_time", 0.0) * times * len(self.vehicles)
        costs += weights.get("tardiness", 0.0) * times * arcs
        costs += weights.get("minimize_max_route", 0.0) * max(times, distances)
        if self.resources:
            costs += weights.get("resource_usage", 0.0) * sum(map(abs, self.resources.usage))
        totals = {
            "distances": distances * scale,
            "times": times,
            "demands": sum(loc.demand or 0 for loc in self.locations),
            "costs": costs * scale,
        }
        for label, total in totals.items():
            if total > MAX_TOTAL:
                raise ValueError(
                    f"{label} could add up to {total:.2g}, more than the solver can handle; "
                    "use smaller numbers"
                )

    def _check_distance_precision(self) -> None:
        """Grid buckets find close points without comparing all pairs."""
        coords = [(loc.x or 0.0, loc.y or 0.0) for loc in self.locations]
        if self.distance_metric == DistanceMetric.HAVERSINE:
            measure = haversine_m
            points = [_on_sphere(lon, lat) for lon, lat in coords]
        else:
            measure = math.dist
            points = coords

        cell = 0.5 / self.distance_scale
        grid: dict[tuple[int, ...], list[int]] = {}
        seen: set[tuple[float, float]] = set()
        for j, point in enumerate(points):
            if coords[j] in seen:
                continue
            seen.add(coords[j])
            bucket = tuple(math.floor(value / cell) for value in point)
            for near in itertools.product(*((c - 1, c, c + 1) for c in bucket)):
                for i in grid.get(near, ()):
                    distance = measure(coords[i], coords[j])
                    if distance > 0 and round(distance * self.distance_scale) == 0:
                        raise ValueError(
                            f"{self.locations[i].label()} and {self.locations[j].label()} "
                            f"are {distance:.4g} apart, which rounds "
                            f"to 0 with distance_scale={self.distance_scale:g}; increase "
                            "distance_scale (e.g. 1000) so distances keep their precision"
                        )
            grid.setdefault(bucket, []).append(j)


# --- Solve results (what the generated script prints) ------------------------

_WARNINGS = "Settings without effect, and other things worth knowing about this result."


class RouteBreak(BaseModel):
    start: int
    duration: int


class Route(BaseModel):
    vehicle_id: int = Field(description="The vehicle's `id`.")
    vehicle_index: int = Field(description="The vehicle's position in `vehicles`.")
    used: bool = Field(description="False when the vehicle stays at its start.")
    location_ids: list[int] = Field(description="Locations visited, start and end included.")
    distance: int = Field(description="Route distance in solver units (after `distance_scale`).")
    arrival_times: list[int] | None = Field(
        default=None,
        description="When the vehicle starts at each location, after any wait; present when times are modeled.",
    )
    breaks: list[RouteBreak] = Field(
        default=[], description="Breaks taken on the way, in the order of their times."
    )
    path: list[list[tuple[float, float]]] | None = Field(
        default=None,
        description="The way along the roads: for each leg, its [longitude, latitude] points. "
        "Only from the API.",
    )


class SolveSuccess(BaseModel):
    status: Literal["success"]
    objective: int = Field(
        description="Total cost in solver units, without the penalty `allow_partial_solution` uses."
    )
    total_distance: int
    routes: list[Route] = Field(description="One route per vehicle, in `vehicles` order.")
    dropped_location_ids: list[int] = Field(description="Locations left unvisited.")
    warnings: list[str] = Field(default=[], description=_WARNINGS)


class SolveNoSolution(BaseModel):
    status: Literal["no_solution"]
    solver_status: int = Field(
        description="OR-Tools `RoutingSearchStatus` value; 4 means that time ran out."
    )
    warnings: list[str] = Field(default=[], description=_WARNINGS)


class SolveError(BaseModel):
    status: Literal["error"]
    error_type: str
    message: str


SolveResult = Annotated[SolveSuccess | SolveNoSolution | SolveError, Field(discriminator="status")]


class ErrorDetail(BaseModel):
    id: str = Field(description="Operation id, also sent in the `X-Operation-ID` header.")
    error: str


class ErrorResponse(BaseModel):
    detail: ErrorDetail
