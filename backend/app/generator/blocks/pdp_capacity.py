from app.models import RoutingConfig


def generate_pdp_capacity_block(cfg: RoutingConfig) -> str:
    if not cfg.constraints.capacity or not cfg.pickups_deliveries:
        return ""

    return """
# Pickup & delivery load: the pickup adds the pair's demand, the delivery removes it
pdp_demands = [0] * len(locations)
paired_nodes: set[int] = set()
for pd in data.get("pickups_deliveries") or []:
    pickup = _node(pd.get("pickup_id"), "pickup_id")
    delivery = _node(pd.get("delivery_id"), "delivery_id")
    load = max(
        _coerce_int(locations[pickup].get("demand"), default=0),
        _coerce_int(locations[delivery].get("demand"), default=0),
    )
    pdp_demands[pickup] = load
    pdp_demands[delivery] = -load
    paired_nodes.update((pickup, delivery))

for node, loc in enumerate(locations):
    if node in paired_nodes or node in depot_nodes:
        continue
    if _coerce_int(loc.get("demand"), default=0) > 0:
        raise ValueError(f"{_label(node)} has demand but is not in a pickup/delivery pair.")

load_callback_index = routing.RegisterUnaryTransitVector(pdp_demands)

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
