from .block import Block

BLOCK = Block(
    ("resources",),
    """
# Custom resource
resource_cfg = data["resources"]
# Vehicles start with nothing used, so there is nothing to give back.
resource_usage = [
    max(used, 0) if node in depot_nodes else used for node, used in enumerate(resource_cfg["usage"])
]
resource_capacities = resource_cfg["capacities"]
resource_name = resource_cfg.get("name") or "Resource"
register_limit("resource", resource_usage, resource_capacities)

resource_index = register_node_transit(resource_usage)
resource_indices = [resource_index] * num_vehicles
for vehicle_id, start in enumerate(starts):
    # Usage at the start that doesn't fit only rules out using the vehicle.
    if resource_usage[start] > resource_capacities[vehicle_id]:
        routing.NextVar(routing.Start(vehicle_id)).SetValue(routing.End(vehicle_id))
        resource_indices[vehicle_id] = routing.RegisterUnaryTransitVector([0] * num_locations)
routing.AddDimensionWithVehicleTransitAndCapacity(
    resource_indices,
    # A stop with negative usage gives back at most what was used; the slack is the rest.
    max(0, -min(resource_usage)),
    resource_capacities,
    True,
    resource_name,
)
""",
)

USAGE_COST = Block(
    ("resource_usage weight",),
    """
# Objective: total resource usage, paid when leaving a stop. Costs can't be negative, so a
# refill is free and skipping it costs what it would have saved.
usage_cost = cost(weight("resource_usage"))
routing.SetArcCostEvaluatorOfAllVehicles(
    register_transit(
        lambda a, b: round(dist_matrix[a][b] * cost_per_distance)
        + usage_cost * max(resource_usage[a], 0)
    )
)
for node, used in enumerate(resource_usage):
    if used < 0:
        refill_savings[node] = -used * usage_cost
if refill_savings:
    # What a refill can't give back saves nothing.
    for vehicle_id in range(num_vehicles):
        routing.GetDimensionOrDie(resource_name).SetSlackCostCoefficientForVehicle(
            usage_cost, vehicle_id
        )
""",
)
