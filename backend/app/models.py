import math
from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationInfo, field_validator, model_validator

ObjectiveName = Literal[
    "distance",
    "vehicles_used",
    "fixed_costs",
    "total_time",
    "tardiness",
    "resource_usage",
    "minimize_max_route",
]
# These weights become integer OR-Tools coefficients, so fractions would be lost.
_INTEGER_WEIGHTS = {
    "vehicles_used",
    "total_time",
    "tardiness",
    "resource_usage",
    "minimize_max_route",
}
_RESERVED_DIMENSIONS = {"Time", "Distance", "Capacity", "Load"}

# OR-Tools strategies that work without extra setup. EVALUATOR_STRATEGY needs a custom
# evaluator and SWEEP needs node coordinates registered with a sweep arranger.
FirstSolutionStrategy = Literal[
    "AUTOMATIC",
    "PATH_CHEAPEST_ARC",
    "PATH_MOST_CONSTRAINED_ARC",
    "SAVINGS",
    "PARALLEL_SAVINGS",
    "CHRISTOFIDES",
    "ALL_UNPERFORMED",
    "BEST_INSERTION",
    "PARALLEL_CHEAPEST_INSERTION",
    "SEQUENTIAL_CHEAPEST_INSERTION",
    "LOCAL_CHEAPEST_INSERTION",
    "LOCAL_CHEAPEST_COST_INSERTION",
    "GLOBAL_CHEAPEST_ARC",
    "LOCAL_CHEAPEST_ARC",
    "FIRST_UNBOUND_MIN_VALUE",
]

MAX_LOCATIONS = 10_000
MAX_VEHICLES = 1_000
MAX_TIME_LIMIT_SECONDS = 3_600


class Constraints(BaseModel):
    capacity: bool = False
    time_windows: bool = False
    max_route_distance: float | None = Field(default=None, ge=0, description="0 or null = no limit")
    max_route_time: int | None = Field(default=None, ge=0, description="0 or null = no limit")
    allow_split_deliveries: bool = False

    @field_validator("allow_split_deliveries")
    def split_deliveries_unsupported(cls, value: bool) -> bool:
        if value:
            raise ValueError("allow_split_deliveries is not supported yet")
        return value


class DistanceMetric(StrEnum):
    EUCLIDEAN = "euclidean"
    MATRIX = "matrix"


class Location(BaseModel):
    id: int
    x: float | None = None
    y: float | None = None
    demand: int | None = Field(default=0, ge=0)
    service_time: int | None = Field(default=0, ge=0)
    time_window: tuple[int, int] | None = None
    skills: list[str] | None = None
    allowed_vehicle_ids: list[int] | None = None
    is_depot: bool = False
    loading_slots: int | None = Field(
        default=None,
        ge=1,
        description="Max vehicles loading/unloading at this depot at the same time.",
    )
    loading_time: int | None = Field(
        default=None,
        ge=0,
        description="Loading time at the start of each route departing this depot.",
    )
    unloading_time: int | None = Field(
        default=None,
        ge=0,
        description="Unloading time at the end of each route returning to this depot.",
    )

    @field_validator("x", "y", mode="before")
    def validate_coord(cls, value: Any) -> float | None:
        if value is None:
            return None
        try:
            return float(value)
        except ValueError as err:
            raise ValueError(f"Coordinate must be numeric, got {value!r}") from err

    @field_validator("time_window", mode="before")
    def validate_time_window(cls, value: Any) -> tuple[int, int] | None:
        if value is None:
            return value
        if not isinstance(value, (list, tuple)) or len(value) != 2:
            raise ValueError("time_window must be a two-element sequence")
        start, end = int(value[0]), int(value[1])
        if start < 0 or end < 0 or start > end:
            raise ValueError("time_window must be non-negative with start <= end")
        return (start, end)


class Objective(BaseModel):
    weights: dict[ObjectiveName, float] | None = Field(default_factory=lambda: {"distance": 1.0})
    primary: ObjectiveName | None = "distance"

    @field_validator("weights")
    def validate_weights(cls, value: dict[str, float] | None) -> dict[str, float] | None:
        for name, weight in (value or {}).items():
            if weight < 0:
                raise ValueError(f"objective weight {name!r} must be non-negative")
            if name in _INTEGER_WEIGHTS and not float(weight).is_integer():
                raise ValueError(f"objective weight {name!r} must be a whole number")
        return value

    @field_validator("primary")
    def primary_in_weights(cls, value: Any, info: ValidationInfo) -> str | None:
        weights = None
        if info and hasattr(info, "data"):
            weights = info.data.get("weights")
        if not weights:
            weights = {"distance": 1.0}
        if value and value not in weights:
            raise ValueError("primary objective must appear in weights keys")
        return value


class PenaltyNode(BaseModel):
    node: int
    penalty: int


class PickupDeliveryPair(BaseModel):
    pickup: int
    delivery: int

    @field_validator("pickup", "delivery", mode="before")
    def validate_indices(cls, value: Any) -> int:
        value = int(value)
        if value < 0:
            raise ValueError("pickup and delivery indices must be non-negative")
        return value


class ResourceConstraint(BaseModel):
    usage: list[int]
    capacities: list[int]
    name: str | None = "Resource"

    @model_validator(mode="after")
    def check_lengths(self) -> "ResourceConstraint":
        if not self.usage or not self.capacities:
            raise ValueError("usage and capacities cannot be empty")
        if self.name in _RESERVED_DIMENSIONS:
            raise ValueError(f"resource name {self.name!r} is reserved; pick another name")
        return self


class SolverOptions(BaseModel):
    first_solution_strategy: FirstSolutionStrategy = "PATH_CHEAPEST_ARC"
    time_limit_seconds: int = Field(
        default=10, ge=0, le=MAX_TIME_LIMIT_SECONDS, description="0 = no time limit"
    )
    log_search: bool = False

    @field_validator("first_solution_strategy", mode="before")
    def normalize_strategy(cls, value: Any) -> Any:
        return value.strip().upper() if isinstance(value, str) else value


class Vehicle(BaseModel):
    id: int
    capacity: int | None = Field(default=None, ge=0)
    start_index: int | None = None
    end_index: int | None = None
    fixed_cost: float | None = Field(default=0.0, ge=0)
    max_route_distance: float | None = Field(default=None, ge=0, description="0 or null = no limit")
    max_route_time: int | None = Field(default=None, ge=0, description="0 or null = no limit")
    skills: list[str] | None = None
    loading_priority: int | None = Field(
        default=0,
        description="Reserved: not used by the generated solver yet.",
    )


class RoutingConfig(BaseModel):
    name: str = Field(default="generated_vrp", description="Used to name the generated file")
    description: str | None = None

    locations: list[Location] = Field(max_length=MAX_LOCATIONS)
    depot_index: int = 0
    vehicles: list[Vehicle] = Field(max_length=MAX_VEHICLES)

    distance_metric: DistanceMetric = DistanceMetric.EUCLIDEAN
    distance_matrix: list[list[int]] | None = None
    distance_scale: float = Field(
        default=1.0,
        gt=0,
        description="Multiplier applied to euclidean distances before rounding to integers.",
    )

    constraints: Constraints = Constraints()
    objective: Objective = Objective()
    solver_options: SolverOptions = SolverOptions()

    pickups_deliveries: list[PickupDeliveryPair] | None = None
    penalties: list[PenaltyNode] | None = None
    resources: ResourceConstraint | None = None

    allow_partial_solution: bool = Field(
        default=False,
        description="Allow dropping non-depot nodes (at a large penalty) when not all can be served.",
    )

    @field_validator("vehicles", mode="before")
    def vehicles_not_empty(cls, value: Any) -> Any:
        if not value:
            raise ValueError("At least one vehicle is required")
        return value

    def depot_nodes(self) -> set[int]:
        """Nodes used as a vehicle start or end; depot_index is the default for both."""
        nodes: set[int] = set()
        for vehicle in self.vehicles:
            nodes.add(self.depot_index if vehicle.start_index is None else vehicle.start_index)
            nodes.add(self.depot_index if vehicle.end_index is None else vehicle.end_index)
        return nodes

    @model_validator(mode="after")
    def validate_consistency(self) -> "RoutingConfig":
        locs = self.locations or []
        vehicles = self.vehicles or []
        num_locations = len(locs)

        if num_locations == 0:
            raise ValueError("locations must contain at least one entry")

        if self.depot_index < 0 or self.depot_index >= num_locations:
            raise ValueError("depot_index out of range for provided locations")

        if len({loc.id for loc in locs}) != num_locations:
            raise ValueError("location ids must be unique")
        vehicle_ids = {v.id for v in vehicles}
        if len(vehicle_ids) != len(vehicles):
            raise ValueError("vehicle ids must be unique")

        if self.distance_metric == DistanceMetric.MATRIX:
            if self.distance_matrix is None:
                raise ValueError("distance_metric='matrix' requires distance_matrix data")
            matrix = self.distance_matrix
            if len(matrix) != num_locations or any(len(row) != num_locations for row in matrix):
                raise ValueError("distance_matrix must be square with size == number of locations")
            if any(cell < 0 for row in matrix for cell in row):
                raise ValueError("distance_matrix values must be non-negative")
        else:
            for idx, loc in enumerate(locs):
                if getattr(loc, "x", None) is None or getattr(loc, "y", None) is None:
                    raise ValueError(
                        f"location at index {idx} (id={getattr(loc, 'id', None)}) missing x/y coordinates required for euclidean distance metric"
                    )
            self._check_euclidean_precision()

        for vehicle in vehicles:
            if vehicle.start_index is not None and (
                vehicle.start_index < 0 or vehicle.start_index >= num_locations
            ):
                raise ValueError(f"vehicle.start_index {vehicle.start_index} out of range")
            if vehicle.end_index is not None and (
                vehicle.end_index < 0 or vehicle.end_index >= num_locations
            ):
                raise ValueError(f"vehicle.end_index {vehicle.end_index} out of range")

        depot_nodes = self.depot_nodes()

        for idx, loc in enumerate(locs):
            has_loading = (
                loc.loading_slots is not None
                or loc.loading_time is not None
                or loc.unloading_time is not None
            )
            if has_loading and idx not in depot_nodes:
                raise ValueError(
                    f"location {idx} has loading_slots/loading_time/unloading_time but is not a vehicle start/end node"
                )
            unknown = set(loc.allowed_vehicle_ids or []) - vehicle_ids
            if unknown:
                raise ValueError(
                    f"location {idx} allowed_vehicle_ids reference unknown vehicle ids {sorted(unknown)}"
                )

        if self.pickups_deliveries:
            used_nodes: set[int] = set()
            for pair in self.pickups_deliveries:
                for label, node in (("pickup", pair.pickup), ("delivery", pair.delivery)):
                    if node >= num_locations:
                        raise ValueError(
                            f"{label} index {node} out of range (num locations {num_locations})"
                        )
                    if node in depot_nodes:
                        raise ValueError(f"{label} index {node} is a vehicle start/end node")
                    if node in used_nodes:
                        raise ValueError(
                            f"node {node} appears in more than one pickup/delivery pair"
                        )
                    used_nodes.add(node)
                if pair.pickup == pair.delivery:
                    raise ValueError("pickup and delivery must be different nodes")

        if self.penalties:
            seen: set[int] = set()
            for node in self.penalties:
                if node.node < 0 or node.node >= num_locations:
                    raise ValueError(
                        f"penalty node {node.node} out of range (num locations {num_locations})"
                    )
                if node.node in depot_nodes:
                    raise ValueError(f"penalty node {node.node} is a vehicle start/end node")
                if node.node in seen:
                    raise ValueError(f"penalty node {node.node} listed more than once")
                seen.add(node.node)
                if node.penalty <= 0:
                    raise ValueError("penalty values must be positive integers")

        if self.resources:
            usage_len = len(self.resources.usage)
            if usage_len != num_locations:
                raise ValueError(
                    f"resource usage length {usage_len} must match number of locations {num_locations}"
                )
            capacities_len = len(self.resources.capacities)
            if capacities_len != len(vehicles):
                raise ValueError(
                    f"resource capacities length {capacities_len} must match number of vehicles {len(vehicles)}"
                )

        weights = self.objective.weights or {}
        if weights.get("tardiness") and not self.constraints.time_windows:
            raise ValueError("tardiness objective requires constraints.time_windows")
        if weights.get("resource_usage") and not self.resources:
            raise ValueError("resource_usage objective requires resources")

        return self

    def _check_euclidean_precision(self) -> None:
        """Reject coordinates whose scaled distances round to zero (e.g. raw lat/lon).

        Points closer than `cell` can only be in the same or a neighbouring grid cell,
        so bucketing keeps this linear instead of comparing every pair.
        """
        cell = 0.5 / self.distance_scale
        grid: dict[tuple[int, int], list[int]] = {}
        points = [(loc.x or 0.0, loc.y or 0.0) for loc in self.locations]
        for j, (bx, by) in enumerate(points):
            cx, cy = math.floor(bx / cell), math.floor(by / cell)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for i in grid.get((cx + dx, cy + dy), ()):
                        ax, ay = points[i]
                        distance = math.hypot(ax - bx, ay - by)
                        if distance > 0 and round(distance * self.distance_scale) == 0:
                            raise ValueError(
                                f"locations {i} and {j} are {distance:.4g} apart, which rounds "
                                f"to 0 with distance_scale={self.distance_scale:g}; increase "
                                "distance_scale (e.g. 1000) so distances keep their precision"
                            )
            grid.setdefault((cx, cy), []).append(j)
