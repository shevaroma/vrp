from app.models import RoutingConfig


def generate_time_window_block(cfg: RoutingConfig) -> str:
    if not cfg.constraints.time_windows:
        return ""

    return """
# Time windows (soft ends when a tardiness weight is set)
time_dimension = ensure_time_dimension()
tardiness_penalty = cost(weight("tardiness"))

if not any(loc.get("time_window") for loc in locations):
    print("Warning: time windows enabled but no location has a time_window.", file=sys.stderr)

def closes_before_idle_arrival(vehicle_id: int, window_end: int) -> bool:
    opens = (locations[starts[vehicle_id]].get("time_window") or [0])[0]
    return _coerce_int(opens) + idle_time(vehicle_id) > window_end

for node, loc in enumerate(locations):
    window = loc.get("time_window")
    if not window:
        continue
    window_start, window_end = _coerce_int(window[0]), _coerce_int(window[1])
    for index in node_indices(node):
        time_var = time_dimension.CumulVar(index)
        time_var.SetMin(window_start)
        vehicle_id = routing.VehicleIndex(index) if routing.IsEnd(index) else -1
        if tardiness_penalty > 0:
            time_dimension.SetCumulVarSoftUpperBound(index, window_end, tardiness_penalty)
        elif vehicle_id >= 0 and closes_before_idle_arrival(vehicle_id, window_end):
            # The window binds a vehicle only when it is used.
            used = routing.ActiveVehicleVar(vehicle_id)
            routing.solver().Add(time_var * used <= window_end)
        else:
            time_var.SetMax(window_end)
"""
