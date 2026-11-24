from app.models import RoutingConfig


def generate_time_window_block(cfg: RoutingConfig) -> str:
    if not cfg.constraints.time_windows:
        return ""

    return """
# Time windows constraint (soft upper bounds when a tardiness weight is set)
time_dimension = ensure_time_dimension()
tardiness_penalty = round(float(objective_weights.get("tardiness", 0)))

if not any(loc.get("time_window") for loc in locations):
    print("Warning: time windows enabled but no location has a time_window.", file=sys.stderr)

for node, loc in enumerate(locations):
    window = loc.get("time_window")
    if not window:
        continue
    window_start, window_end = _coerce_int(window[0]), _coerce_int(window[1])
    for index in node_indices(node):
        if tardiness_penalty > 0:
            time_dimension.CumulVar(index).SetMin(window_start)
            time_dimension.SetCumulVarSoftUpperBound(index, window_end, tardiness_penalty)
        else:
            time_dimension.CumulVar(index).SetRange(window_start, window_end)
"""
