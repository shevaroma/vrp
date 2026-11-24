from app.models import RoutingConfig


def generate_capacity_block(cfg: RoutingConfig) -> str:
    if not cfg.constraints.capacity or cfg.pickups_deliveries:
        return ""

    return """
# Capacity constraint (VRP mode)
demands: list[int] = []
for loc in locations:
    demand_value = _coerce_int(loc.get("demand"), default=0)
    if demand_value < 0:
        raise ValueError(
            f"Negative demand detected at location {loc.get('id')}: {demand_value}."
        )
    demands.append(demand_value)

def demand_callback(from_index: int) -> int:
    return demands[manager.IndexToNode(from_index)]

demand_callback_index = routing.RegisterUnaryTransitCallback(demand_callback)

total_demand = sum(demands)
vehicle_capacities: list[int] = []
for vehicle in vehicles:
    raw_cap = vehicle.get("capacity")
    capacity_val = total_demand if raw_cap is None else _coerce_int(raw_cap)
    if capacity_val < 0:
        raise ValueError(f"Vehicle capacity cannot be negative: {raw_cap!r}")
    vehicle_capacities.append(capacity_val)

routing.AddDimensionWithVehicleCapacity(
    demand_callback_index,
    0,
    vehicle_capacities,
    True,
    "Capacity",
)
"""
