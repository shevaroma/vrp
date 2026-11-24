from app.models import RoutingConfig


def generate_pickup_delivery_block(cfg: RoutingConfig) -> str:
    if not cfg.pickups_deliveries:
        return ""

    return """
# Pickup & Delivery (PDP) constraint: same vehicle, pickup visited first
distance_dimension = ensure_distance_dimension()
pd_time_dimension = routing.GetDimensionOrDie("Time") if has_dimension("Time") else None
solver = routing.solver()

for pd in data.get("pickups_deliveries") or []:
    pickup_index = visit_index(_node(pd.get("pickup"), "pickup"), "pickup")
    delivery_index = visit_index(_node(pd.get("delivery"), "delivery"), "delivery")

    routing.AddPickupAndDelivery(pickup_index, delivery_index)
    solver.Add(routing.VehicleVar(pickup_index) == routing.VehicleVar(delivery_index))
    solver.Add(
        distance_dimension.CumulVar(pickup_index) <= distance_dimension.CumulVar(delivery_index)
    )
    if pd_time_dimension is not None:
        solver.Add(
            pd_time_dimension.CumulVar(pickup_index) <= pd_time_dimension.CumulVar(delivery_index)
        )
"""
