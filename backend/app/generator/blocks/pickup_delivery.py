from app.models import RoutingConfig


def generate_pickup_delivery_block(cfg: RoutingConfig) -> str:
    if not cfg.pickups_deliveries:
        return ""

    return """
# Pickup & delivery: same vehicle, pickup first
distance_dimension = ensure_distance_dimension()
pd_time_dimension = routing.GetDimensionOrDie("Time") if has_dimension("Time") else None
solver = routing.solver()

for pd in data.get("pickups_deliveries") or []:
    pickup_index = visit_index(_node(pd.get("pickup_id"), "pickup_id"), "pickup_id")
    delivery_index = visit_index(_node(pd.get("delivery_id"), "delivery_id"), "delivery_id")

    routing.AddPickupAndDelivery(pickup_index, delivery_index)
    solver.Add(routing.VehicleVar(pickup_index) == routing.VehicleVar(delivery_index))
    solver.Add(
        distance_dimension.CumulVar(pickup_index) <= distance_dimension.CumulVar(delivery_index)
    )
    if pd_time_dimension is not None:
        # Skipped stops keep their time windows, so the order binds only a served pair.
        served = routing.ActiveVar(pickup_index)
        pickup_time = pd_time_dimension.CumulVar(pickup_index)
        solver.Add(pickup_time * served <= pd_time_dimension.CumulVar(delivery_index))
"""
