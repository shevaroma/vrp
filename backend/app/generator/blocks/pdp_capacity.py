from app.models import RoutingConfig


def generate_pdp_capacity_block(cfg: RoutingConfig) -> str:
    if not cfg.constraints.capacity or not cfg.pickups_deliveries:
        return ""

    return """
# PDP capacity (signed loads): the pickup loads the pair's demand, the delivery unloads it
pdp_demands = [0] * len(locations)
for pd in data.get("pickups_deliveries") or []:
    pickup = _node(pd.get("pickup"), "pickup")
    delivery = _node(pd.get("delivery"), "delivery")
    load = max(
        _coerce_int(locations[pickup].get("demand"), default=0),
        _coerce_int(locations[delivery].get("demand"), default=0),
    )
    pdp_demands[pickup] = load
    pdp_demands[delivery] = -load

def pdp_load_callback(index: int) -> int:
    return pdp_demands[manager.IndexToNode(index)]

load_callback_index = routing.RegisterUnaryTransitCallback(pdp_load_callback)

total_load = sum(d for d in pdp_demands if d > 0)
vehicle_caps: list[int] = []
for vehicle in vehicles:
    raw_cap = vehicle.get("capacity")
    vehicle_caps.append(total_load if raw_cap is None else _coerce_int(raw_cap))

routing.AddDimensionWithVehicleCapacity(
    load_callback_index,
    0,
    vehicle_caps,
    True,
    "Load",
)
"""
