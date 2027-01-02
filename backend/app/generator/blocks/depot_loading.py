from .block import Block

BLOCK = Block(
    ("loading_slots",),
    """
# Depot loading slots
solver = routing.solver()
for node, loc in enumerate(locations):
    if loc.get("loading_slots") is None or node not in depot_nodes:
        continue
    slots = _coerce_int(loc.get("loading_slots"))
    loading = _coerce_int(loc.get("loading_time"), default=0)
    unloading = _coerce_int(loc.get("unloading_time"), default=0)
    if not loading and not unloading:
        continue

    time_dimension = ensure_time_dimension()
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
""",
)
