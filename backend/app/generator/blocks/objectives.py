from app.models import RoutingConfig

# The distance weight is applied in the base template, tardiness in the time windows block.
_VEHICLE_COSTS = """
# Objective: vehicles used and fixed costs
vehicles_used_cost = float(objective_weights.get("vehicles_used", 0))
fixed_cost_weight = float(objective_weights.get("fixed_costs", 0))
for vehicle_id, vehicle in enumerate(vehicles):
    vehicle_cost = round(
        vehicles_used_cost + fixed_cost_weight * float(vehicle.get("fixed_cost") or 0)
    )
    if vehicle_cost > 0:
        routing.SetFixedCostOfVehicle(vehicle_cost, vehicle_id)
"""

_TOTAL_TIME = """
# Objective: total route time
ensure_time_dimension().SetSpanCostCoefficientForAllVehicles(
    round(float(objective_weights["total_time"]))
)
"""

_RESOURCE_USAGE = """
# Objective: total resource usage
resource_dim_name = (data.get("resources") or {}).get("name") or "Resource"
routing.GetDimensionOrDie(resource_dim_name).SetSpanCostCoefficientForAllVehicles(
    round(float(objective_weights["resource_usage"]))
)
"""

_MINIMIZE_MAX_ROUTE = """
# Objective: longest route (time if modeled, else distance)
if has_dimension("Time"):
    # Routes can start late, so each one is timed from its own start.
    time_dimension = ensure_time_dimension()
    routing.AddDimensionWithVehicleTransits(
        time_transits, horizon, horizon, True, "Route duration"
    )
    span_dimension = routing.GetDimensionOrDie("Route duration")
    for vehicle_id in range(num_vehicles):
        duration = span_dimension.CumulVar(routing.End(vehicle_id))
        start_var = time_dimension.CumulVar(routing.Start(vehicle_id))
        end_var = time_dimension.CumulVar(routing.End(vehicle_id))
        routing.solver().Add(duration == end_var - start_var)
        routing.AddWeightedVariableMinimizedByFinalizer(duration, 1)
else:
    span_dimension = ensure_distance_dimension()
span_dimension.SetGlobalSpanCostCoefficient(
    round(float(objective_weights["minimize_max_route"]))
)
"""


def generate_objectives_block(cfg: RoutingConfig) -> str:
    weights = cfg.objective.weights or {}
    segments: list[str] = []

    if weights.get("vehicles_used") or weights.get("fixed_costs"):
        segments.append(_VEHICLE_COSTS)
    if weights.get("total_time"):
        segments.append(_TOTAL_TIME)
    if weights.get("resource_usage"):
        segments.append(_RESOURCE_USAGE)
    if weights.get("minimize_max_route"):
        segments.append(_MINIMIZE_MAX_ROUTE)

    return "\n".join(segments)
