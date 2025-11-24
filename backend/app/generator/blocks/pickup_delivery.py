from app.models import RoutingConfig


def generate_pickup_delivery_block(cfg: RoutingConfig) -> str:
    if not getattr(cfg, "pickups_deliveries", None):
        return ""

    return """
# Pickup & Delivery (PDP) constraints
_pairs = data.get("pickups_deliveries") or []
dim_names = list(routing.GetAllDimensionNames())
time_dimension = routing.GetDimensionOrDie("Time") if "Time" in dim_names else None

for pd in _pairs:
    # Normalize formats
    if isinstance(pd, dict):
        pickup_node = pd.get("pickup")
        delivery_node = pd.get("delivery")
    elif isinstance(pd, (list, tuple)) and len(pd) >= 2:
        pickup_node, delivery_node = pd[0], pd[1]
    else:
        print("Warning: invalid pickup-delivery pair:", pd)
        continue

    # Validate indices
    if not isinstance(pickup_node, int) or not isinstance(delivery_node, int):
        print(f"Warning: non-integer pickup/delivery indices: {pd}")
        continue

    if pickup_node < 0 or pickup_node >= len(locations):
        print(f"Warning: pickup index {pickup_node} out of range")
        continue
    if delivery_node < 0 or delivery_node >= len(locations):
        print(f"Warning: delivery index {delivery_node} out of range")
        continue

    # Convert to routing indices
    pickup_index = manager.NodeToIndex(pickup_node)
    delivery_index = manager.NodeToIndex(delivery_node)

    routing.AddPickupAndDelivery(pickup_index, delivery_index)

    # Enforce same vehicle
    routing.solver().Add(
        routing.VehicleVar(pickup_index) == routing.VehicleVar(delivery_index)
    )

    if time_dimension is not None:
        routing.solver().Add(
            time_dimension.CumulVar(pickup_index) <= time_dimension.CumulVar(delivery_index)
        )
"""
