from app.models import RoutingConfig

_TIMES = """
# The longest rides below need times
ensure_time_dimension()
"""

_PAIRS = """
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

_LAST_IN_FIRST_OUT = """
# Last in, first out: a delivery only when nothing picked up after it is still on board
routing.SetPickupAndDeliveryPolicyOfAllVehicles(routing.PICKUP_AND_DELIVERY_LIFO)
"""

_LONGEST_RIDES = """
# Longest rides: from the end of the pickup until the delivery starts
for number, pd in enumerate(data.get("pickups_deliveries") or []):
    limit = pd.get("max_ride_time")
    if not limit:
        continue
    pickup, delivery = _node(pd["pickup_id"], "pickup_id"), _node(pd["delivery_id"], "delivery_id")
    direct = travel_time(pickup, delivery, max(vehicle_speeds))
    if direct > limit:
        warnings.append(
            f"The trip from {_label(pickup)} to {_label(delivery)} takes {direct}, "
            f"more than its `max_ride_time` of {limit}."
        )
    limit += service_times[pickup]
    # OR-Tools' own limit helps the search to find plans, but doesn't always hold.
    pd_time_dimension.SetPickupToDeliveryLimitFunctionForPair(
        lambda *_, limit=limit: limit, number
    )
    pickup_index, delivery_index = manager.NodeToIndex(pickup), manager.NodeToIndex(delivery)
    ride = pd_time_dimension.CumulVar(delivery_index) - pd_time_dimension.CumulVar(pickup_index)
    solver.Add(ride * routing.ActiveVar(pickup_index) <= limit)
"""


def generate_pickup_delivery_block(cfg: RoutingConfig) -> str:
    if not cfg.pickups_deliveries:
        return ""
    has_rides = any(pair.max_ride_time for pair in cfg.pickups_deliveries)
    segments = [
        _TIMES if has_rides else "",
        _PAIRS,
        _LAST_IN_FIRST_OUT if cfg.constraints.last_in_first_out else "",
        _LONGEST_RIDES if has_rides else "",
    ]
    return "".join(segments)
