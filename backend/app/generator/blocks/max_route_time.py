from app.models import RoutingConfig


def generate_max_route_time_block(cfg: RoutingConfig) -> str:
    has_limit = bool(cfg.constraints.max_route_time) or any(v.max_route_time for v in cfg.vehicles)
    if not has_limit:
        return ""

    return """
# Max route time constraint (per-vehicle limit overrides the global one; 0 = no limit)
time_dimension = ensure_time_dimension()
global_route_time = (data.get("constraints") or {}).get("max_route_time")
for vehicle_id, vehicle in enumerate(vehicles):
    raw_limit = vehicle.get("max_route_time")
    limit = global_route_time if raw_limit is None else raw_limit
    if limit is not None and _coerce_int(limit) > 0:
        # Span = end - start, so the limit is a duration even when routes start late.
        time_dimension.SetSpanUpperBoundForVehicle(_coerce_int(limit), vehicle_id)
"""
