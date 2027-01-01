from app.models import RoutingConfig


def generate_driver_breaks_block(cfg: RoutingConfig) -> str:
    if not any(vehicle.breaks for vehicle in cfg.vehicles):
        return ""

    return """
# Driver breaks, in driving or waiting time; before or after the route the driver is free anyway
time_dimension = ensure_time_dimension()
solver = routing.solver()
visit_times = [service_times[manager.IndexToNode(index)] for index in range(routing.Size())]
for vehicle_id, vehicle in enumerate(vehicles):
    used = routing.ActiveVehicleVar(vehicle_id)
    end_var = time_dimension.CumulVar(routing.End(vehicle_id))
    unloading = unloading_times[ends[vehicle_id]]
    for number, item in enumerate(vehicle.get("breaks") or []):
        name = f"break_{vehicle_id}_{number}"
        duration = item["duration"]
        start_var = solver.IntVar(*item["time_window"], name)
        break_intervals[vehicle_id].append(
            solver.FixedDurationIntervalVar(start_var, duration, used, name)
        )
        if unloading:
            # To OR-Tools, unloading is a part of the last drive, which breaks may interrupt.
            before = start_var + duration + unloading <= end_var
            solver.Add(before + (start_var >= end_var) + (used == 0) >= 1)
    if break_intervals[vehicle_id]:
        time_dimension.SetBreakIntervalsOfVehicle(
            break_intervals[vehicle_id], vehicle_id, visit_times
        )
        solver.Add(
            solver.DisjunctiveConstraint(break_intervals[vehicle_id], f"breaks_{vehicle_id}")
        )
"""
