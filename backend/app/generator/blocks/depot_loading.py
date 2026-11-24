from app.models import RoutingConfig


def generate_depot_loading_block(cfg: RoutingConfig) -> str:
    """Limit how many vehicles can load/unload at a depot at the same time.

    Each vehicle starting at a depot with `loading_slots` gets a loading interval at its
    route start; each vehicle ending there gets an unloading interval at its route end.
    A cumulative constraint caps overlapping intervals at `loading_slots`. Intervals of
    unused vehicles are inactive, so they do not occupy a slot.
    """
    has_slots = any(
        loc.loading_slots is not None and (loc.loading_time or loc.unloading_time)
        for loc in cfg.locations
    )
    if not has_slots:
        return ""

    return """
# Depot loading slots (cumulative constraint over loading/unloading intervals)
time_dimension = ensure_time_dimension()
solver = routing.solver()
for node, loc in enumerate(locations):
    if loc.get("loading_slots") is None or node not in depot_nodes:
        continue
    slots = _coerce_int(loc.get("loading_slots"))
    loading = _coerce_int(loc.get("loading_time"), default=0)
    unloading = _coerce_int(loc.get("unloading_time"), default=0)

    intervals = []
    for vehicle_id in range(num_vehicles):
        active = routing.ActiveVehicleVar(vehicle_id)
        if starts[vehicle_id] == node and loading > 0:
            start_var = time_dimension.CumulVar(routing.Start(vehicle_id))
            intervals.append(
                solver.FixedDurationIntervalVar(
                    start_var, loading, active, f"load_{node}_{vehicle_id}"
                )
            )
        if ends[vehicle_id] == node and unloading > 0:
            # End cumul already includes unloading, so the interval ends there.
            start_var = (time_dimension.CumulVar(routing.End(vehicle_id)) - unloading).Var()
            intervals.append(
                solver.FixedDurationIntervalVar(
                    start_var, unloading, active, f"unload_{node}_{vehicle_id}"
                )
            )

    if len(intervals) > slots:
        solver.Add(
            solver.Cumulative(intervals, [1] * len(intervals), slots, f"depot_slots_{node}")
        )
"""
