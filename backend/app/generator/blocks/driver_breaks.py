from app.models import RoutingConfig

_START = """
# Driver breaks, in driving or waiting time; before or after the route the driver is free anyway
time_dimension = ensure_time_dimension()
solver = routing.solver()
"""

_SET_TIMES = """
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
        solver.Add(
            solver.DisjunctiveConstraint(break_intervals[vehicle_id], f"breaks_{vehicle_id}")
        )
"""

_AFTER_WORK = """
# Breaks after work. OR-Tools leaves their times to trial and error, so these are in order, each
# as late as the rule allows, and the limits show right away how many of them a route needs.
routing.AddDimensionWithVehicleTransits(time_transits, horizon, horizon, True, "Route work")
routing.AddConstantDimensionWithSlack(0, MAX_BREAKS_AFTER_WORK, 0, False, "Route breaks")


def settle(var: Any, target: int) -> None:
    if times_first:
        routing.AddWeightedVariableTargetToFinalizer(var, target, 2**62)
    else:
        routing.AddVariableTargetToFinalizer(var, target)


longest_work = max((vehicle.get("break_after") or {}).get("work_time", horizon) for vehicle in vehicles)
for node, service in enumerate(service_times):
    if node not in depot_nodes and service > longest_work:
        warnings.append(
            f"The work at {_label(node)} takes {service}, more than the `work_time` of any vehicle."
        )
work_breaks: dict[int, tuple[Any, list[Any]]] = {}  # vehicle -> number of its breaks, their starts
for vehicle_id, vehicle in enumerate(vehicles):
    rule = vehicle.get("break_after")
    if not rule:
        continue
    work_time, duration = rule["work_time"], rule["duration"]
    depot_work = max(service_times[starts[vehicle_id]], unloading_times[ends[vehicle_id]])
    if depot_work > work_time:
        warnings.append(
            f"Vehicle {vehicle['id']} can't be used, because loading or unloading takes "
            f"{depot_work}, more than its `work_time` of {work_time}."
        )
        solver.Add(routing.ActiveVehicleVar(vehicle_id) == 0)
    for node, service in enumerate(service_times):
        if node not in depot_nodes and service > work_time:
            routing.VehicleVar(manager.NodeToIndex(node)).RemoveValue(vehicle_id)
    used = routing.ActiveVehicleVar(vehicle_id)
    route_start = time_dimension.CumulVar(routing.Start(vehicle_id))
    route_end = time_dimension.CumulVar(routing.End(vehicle_id))
    work = routing.GetDimensionOrDie("Route work").CumulVar(routing.End(vehicle_id))
    count = routing.GetDimensionOrDie("Route breaks").CumulVar(routing.End(vehicle_id))
    most_breaks = breaks_after_work(vehicle)
    solver.Add(count <= most_breaks * used)
    solver.Add(route_end - route_start == work + count * duration)
    solver.Add(work * used <= (count + 1) * work_time)
    settle(route_start, 0)
    unloading = unloading_times[ends[vehicle_id]]
    last_start = horizon + most_breaks * (work_time + duration)
    rested = route_start
    work_breaks[vehicle_id] = (count, [])
    for number in range(most_breaks):
        name = f"break_after_work_{vehicle_id}_{number}"
        taken = (count > number).Var()
        start_var = solver.IntVar(0, last_start, name)
        solver.Add(start_var >= rested)
        solver.Add(start_var <= rested + work_time)
        solver.Add((route_end - rested) * used <= work_time + horizon * taken)
        solver.Add((start_var + duration + unloading) * taken <= route_end)
        settle(start_var, last_start)
        work_breaks[vehicle_id][1].append(start_var)
        break_intervals[vehicle_id].append(
            solver.FixedDurationIntervalVar(start_var, duration, taken, name)
        )
        rested = start_var + duration
    solver.Add((route_end - rested) * used <= work_time)
    settle(route_end, 0)
    settle(count, 0)


# When a break is as late as possible, the driver may wait for it on arrival. Here it starts right
# away, and the solver checks the result.
def without_needless_waits(solution: Any, read_routes: Any) -> Any:
    for vehicle_id, (count, start_vars) in work_breaks.items():
        rule, index = vehicles[vehicle_id]["break_after"], routing.Start(vehicle_id)
        begin = rested = solution.Min(time_dimension.CumulVar(index))
        planned: list[int] = []
        while routing.IsVehicleUsed(solution, vehicle_id) and not routing.IsEnd(index):
            stop, service = solution.Value(routing.NextVar(index)), visit_times[index]
            leave = begin + service
            drive = time_dimension.GetTransitValue(index, stop, vehicle_id) - service
            opens, work = 0, unloading_times[ends[vehicle_id]]
            if routing.IsEnd(stop):
                drive -= work
            else:
                opens, work = time_dimension.CumulVar(stop).Min(), visit_times[stop]
            begin = max(leave + drive, opens)
            while begin + work > rested + rule["work_time"]:
                if len(planned) == len(start_vars):
                    return solution
                arrive = leave + drive
                start = min(rested + rule["work_time"], max(arrive, begin - rule["duration"]))
                planned.append(start)
                drive = max(0, arrive - start)
                leave = rested = start + rule["duration"]
                begin = max(leave + drive, opens)
            index = stop
        solver.Add(count == len(planned))
        for start_var, start in zip(start_vars, planned):
            solver.Add(start_var == start)
    better = read_routes(_stops_by_route(routing, solution))

    def rating(plan: Any) -> tuple[int, int]:
        end_vars = [time_dimension.CumulVar(routing.End(v)) for v in range(num_vehicles)]
        return plan.ObjectiveValue(), sum(map(plan.Min, end_vars))

    return better if better and rating(better) < rating(solution) else solution


improve_times.append(without_needless_waits)
"""

_END = """
visit_times = [service_times[manager.IndexToNode(index)] for index in range(routing.Size())]
for vehicle_id, intervals in enumerate(break_intervals):
    if intervals:
        time_dimension.SetBreakIntervalsOfVehicle(intervals, vehicle_id, visit_times)
"""


def generate_driver_breaks_block(cfg: RoutingConfig) -> str:
    segments = [
        _SET_TIMES if any(vehicle.breaks for vehicle in cfg.vehicles) else "",
        _AFTER_WORK if any(vehicle.break_after for vehicle in cfg.vehicles) else "",
    ]
    return _START + "".join(segments) + _END if any(segments) else ""
