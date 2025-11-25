from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field, ValidationInfo, field_validator, model_validator


class Constraints(BaseModel):
    capacity: bool = False
    time_windows: bool = False
    max_route_distance: float | None = None
    max_route_time: int | None = None
    allow_split_deliveries: bool = False  # advanced; generator can warn if enabled


class DistanceMetric(StrEnum):
    EUCLIDEAN = "euclidean"
    MATRIX = "matrix"


class Location(BaseModel):
    id: int
    x: float | None = None
    y: float | None = None
    demand: float | int | str | None = 0
    service_time: int | None = 0
    time_window: tuple[int, int] | None = None
    skills: list[str] | None = None
    allowed_vehicle_ids: list[int] | None = None
    is_depot: bool = False
    loading_slots: int | None = Field(
        default=None, description="If > 1, expand this depot into N slot nodes."
    )
    loading_time: float | None = Field(
        default=None,
        description="Additional loading time at depot (added to service_time).",
    )
    unloading_time: float | None = Field(
        default=None,
        description="Additional unloading time at depot (added to service_time).",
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

    @field_validator("loading_slots")
    def validate_slots(cls, value: Any) -> int | None:
        if value is None:
            return value
        if not isinstance(value, int) or value < 1:
            raise ValueError("loading_slots must be a positive integer (>= 1).")
        return value

    @field_validator("loading_time", "unloading_time")
    def validate_times(cls, value: Any) -> float | None:
        if value is None:
            return value
        if value < 0:
            raise ValueError("loading_time/unloading_time must be non-negative.")
        return float(value)


class Objective(BaseModel):
    weights: dict[str, float] | None = Field(default_factory=lambda: {"distance": 1.0})
    primary: str | None = "distance"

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
        if not all(isinstance(x, int) for x in self.usage):
            raise ValueError("usage values must be integers")
        if not all(isinstance(x, int) for x in self.capacities):
            raise ValueError("capacities values must be integers")
        return self


class SolverOptions(BaseModel):
    first_solution_strategy: str = "PATH_CHEAPEST_ARC"
    time_limit_seconds: int = 10
    log_search: bool = False


class Vehicle(BaseModel):
    id: int
    capacity: int | None = None
    start_index: int | None = None
    end_index: int | None = None
    fixed_cost: float | None = 0.0
    max_route_distance: float | None = None
    max_route_time: int | None = None
    skills: list[str] | None = None
    loading_priority: int | None = Field(
        default=0,
        description="Optional priority for depot queueing (lower = higher priority).",
    )


class RoutingConfig(BaseModel):
    name: str = Field(
        default="generated_vrp", description="Used to name the generated file"
    )
    description: str | None = None

    locations: list[Location]
    depot_index: int = 0
    vehicles: list[Vehicle]

    distance_metric: DistanceMetric = DistanceMetric.EUCLIDEAN
    distance_matrix: list[list[int]] | None = None

    constraints: Constraints = Constraints()
    objective: Objective = Objective()
    solver_options: SolverOptions = SolverOptions()

    pickups_deliveries: list[PickupDeliveryPair] | None = None
    penalties: list[PenaltyNode] | None = None
    resources: ResourceConstraint | None = None

    allow_partial_solution: bool = False

    @field_validator("vehicles", mode="before")
    def vehicles_not_empty(cls, value: Any) -> Any:
        if not value:
            raise ValueError("At least one vehicle is required")
        return value

    @model_validator(mode="after")
    def validate_consistency(self) -> "RoutingConfig":
        locs = self.locations or []
        vehicles = self.vehicles or []
        num_locations = len(locs)

        if num_locations == 0:
            raise ValueError("locations must contain at least one entry")

        if not isinstance(self.depot_index, int):
            raise ValueError("depot_index must be an integer")
        if self.depot_index < 0 or self.depot_index >= num_locations:
            raise ValueError("depot_index out of range for provided locations")

        if self.distance_metric == DistanceMetric.MATRIX:
            if self.distance_matrix is None:
                raise ValueError(
                    "distance_metric='matrix' requires distance_matrix data"
                )
            matrix = self.distance_matrix
            if len(matrix) != num_locations or any(
                len(row) != num_locations for row in matrix
            ):
                raise ValueError(
                    "distance_matrix must be square with size == number of locations"
                )
        else:
            for idx, loc in enumerate(locs):
                if getattr(loc, "x", None) is None or getattr(loc, "y", None) is None:
                    raise ValueError(
                        f"location at index {idx} (id={getattr(loc, 'id', None)}) missing x/y coordinates required for euclidean distance metric"
                    )

        for vehicle in vehicles:
            if vehicle.start_index is not None and (
                vehicle.start_index < 0 or vehicle.start_index >= num_locations
            ):
                raise ValueError(
                    f"vehicle.start_index {vehicle.start_index} out of range"
                )
            if vehicle.end_index is not None and (
                vehicle.end_index < 0 or vehicle.end_index >= num_locations
            ):
                raise ValueError(f"vehicle.end_index {vehicle.end_index} out of range")

        if self.pickups_deliveries:
            for pair in self.pickups_deliveries:
                if pair.pickup >= num_locations:
                    raise ValueError(
                        f"pickup index {pair.pickup} out of range (num locations {num_locations})"
                    )
                if pair.delivery >= num_locations:
                    raise ValueError(
                        f"delivery index {pair.delivery} out of range (num locations {num_locations})"
                    )

        if self.penalties:
            for node in self.penalties:
                if node.node < 0 or node.node >= num_locations:
                    raise ValueError(
                        f"penalty node {node.node} out of range (num locations {num_locations})"
                    )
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

        return self
