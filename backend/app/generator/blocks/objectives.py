from app.models import RoutingConfig

# Distance is priced in the base template, tardiness and resource usage in their own blocks.
_VEHICLE_COSTS = """
# Objective: vehicles used and fixed costs
for vehicle_id, fixed_cost in enumerate(fixed_costs):
    routing.SetFixedCostOfVehicle(cost(fixed_cost), vehicle_id)
"""

_TOTAL_TIME = """
# Objective: total route time
time_dimension, time_cost = ensure_time_dimension(), cost(weight("total_time"))
for vehicle_id, vehicle in enumerate(vehicles):
    if rule := vehicle.get("break_after"):
        # Priced apart, work and breaks have a cost before the breaks have a time.
        work, count = routing.GetDimensionOrDie("Route work"), routing.GetDimensionOrDie("Route breaks")
        work.SetSpanCostCoefficientForVehicle(time_cost, vehicle_id)
        per_break = rule["duration"] * time_cost
        count.SetCumulVarSoftUpperBound(routing.End(vehicle_id), 0, per_break)
    else:
        time_dimension.SetSpanCostCoefficientForVehicle(time_cost, vehicle_id)
"""

_MINIMIZE_MAX_ROUTE = """
# Objective: longest route (its time if there is any time data, else its distance)
has_time_data = (
    time_matrix is not None
    or any(service_times)
    or any(unloading_times)
    or any(item.get("speed") for item in (data, *vehicles))
)
if has_time_data or has_dimension("Time"):
    # Routes can start late, so each one is timed from its own start.
    span_dimension = ensure_duration_dimension()
    for vehicle_id in range(num_vehicles):
        duration = span_dimension.CumulVar(routing.End(vehicle_id))
        routing.AddWeightedVariableMinimizedByFinalizer(duration, 1)
    span_dimension.SetGlobalSpanCostCoefficient(cost(weight("minimize_max_route")))
else:
    # These distances are scaled already.
    ensure_distance_dimension().SetGlobalSpanCostCoefficient(
        round(weight("minimize_max_route") * cost_precision)
    )
"""


def generate_objectives_block(cfg: RoutingConfig) -> str:
    weights = cfg.objective.weights or {}
    segments: list[str] = []

    if weights.get("vehicles_used") or weights.get("fixed_costs"):
        segments.append(_VEHICLE_COSTS)
    if weights.get("total_time"):
        segments.append(_TOTAL_TIME)
    if weights.get("minimize_max_route"):
        segments.append(_MINIMIZE_MAX_ROUTE)

    return "\n".join(segments)
