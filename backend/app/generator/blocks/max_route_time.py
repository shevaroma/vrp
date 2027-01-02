from .block import Block

BLOCK = Block(
    ("max_route_time",),
    """
# Max route time (a vehicle's limit overrides the global one; 0 = none)
time_dimension = ensure_time_dimension()
for vehicle_id, vehicle in enumerate(vehicles):
    if limit := route_time_limit(vehicle):
        # Span = end - start, so the limit is a duration even when routes start late.
        limit_span(time_dimension, vehicle_id, limit, idle_time(vehicle_id))
        route_limits[vehicle_id]["max_route_time"] = limit
""",
)
