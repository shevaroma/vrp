from .block import Block

BLOCK = Block(
    ("max_route_distance",),
    """
# Max route distance (a vehicle's limit overrides the global one; 0 = none)
distance_dimension = ensure_distance_dimension()
global_route_distance = (data.get("constraints") or {}).get("max_route_distance")
for vehicle_id, vehicle in enumerate(vehicles):
    raw_limit = vehicle.get("max_route_distance")
    limit = global_route_distance if raw_limit is None else raw_limit
    if limit is not None and float(limit) > 0:
        # No route is longer than the horizon, so a limit past it changes nothing.
        longest = math.floor(min(float(limit) * distance_scale, distance_horizon) + 1e-6)
        idle_span = dist_matrix[starts[vehicle_id]][ends[vehicle_id]]
        limit_span(distance_dimension, vehicle_id, longest, idle_span)
        shown = min(float(limit) * distance_scale, 2**53) + 1e-6
        route_limits[vehicle_id]["max_route_distance"] = math.floor(shown)
""",
)
