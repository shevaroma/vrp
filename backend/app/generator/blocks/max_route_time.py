from app.models import RoutingConfig


def generate_max_route_time_block(cfg: RoutingConfig) -> str:
    has_limit = bool(cfg.constraints.max_route_time) or any(v.max_route_time for v in cfg.vehicles)
    if not has_limit:
        return ""

    return """
# Max route time (a vehicle's limit overrides the global one; 0 = none)
time_dimension = ensure_time_dimension()
for vehicle_id, vehicle in enumerate(vehicles):
    if limit := route_time_limit(vehicle):
        # Span = end - start, so the limit is a duration even when routes start late.
        limit_span(time_dimension, vehicle_id, limit, idle_time(vehicle_id))
"""
