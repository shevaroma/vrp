from app.models import RoutingConfig


def generate_time_window_block(cfg: RoutingConfig) -> str:
    if not cfg.constraints.time_windows:
        return ""

    return """
# Time windows constraint
location_windows = []
service_times = []
for loc in locations:
    base_service = int(loc.get('service_time', 0) or 0)

    # If this location is a depot-like node with extra loading/unloading metadata,
    # add those to the service time (generator supports both real depots and virtual copies).
    extra = 0
    lt = loc.get('loading_time')
    ut = loc.get('unloading_time')
    if lt is not None:
        extra += int(lt)
    if ut is not None:
        extra += int(ut)

    total_service = max(0, base_service + extra)
    service_times.append(total_service)

    window = loc.get('time_window')
    if window is None:
        location_windows.append(None)
    else:
        location_windows.append((int(window[0]), int(window[1])))

if not any(location_windows):
    print("Warning: Time windows enabled but no location time_window values provided.")
else:
    horizon = max(w[1] for w in location_windows if w) + max(service_times or [0])
    if horizon <= 0:
        horizon = 3600 * max(1, len(locations))

    def time_callback(from_index: int, to_index: int) -> int:
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        travel = int(dist_matrix[from_node][to_node])
        service = service_times[from_node]
        return travel + service

    dim_names = list(routing.GetAllDimensionNames())
    if "Time" in dim_names:
        time_dimension = routing.GetDimensionOrDie("Time")
    else:
        transit_index = routing.RegisterTransitCallback(time_callback)
        routing.AddDimension(
            transit_index,
            0,
            int(horizon),
            False,
            "Time",
        )
        time_dimension = routing.GetDimensionOrDie("Time")

    for node_idx, window in enumerate(location_windows):
        if window is None:
            continue
        index = manager.NodeToIndex(node_idx)
        time_dimension.CumulVar(index).SetRange(window[0], window[1])

    for vehicle_id in range(len(vehicles)):
        start_index = routing.Start(vehicle_id)
        end_index = routing.End(vehicle_id)
        time_dimension.CumulVar(start_index).SetRange(0, horizon)
        time_dimension.CumulVar(end_index).SetRange(0, horizon)
        routing.AddVariableMinimizedByFinalizer(time_dimension.CumulVar(start_index))
        routing.AddVariableMinimizedByFinalizer(time_dimension.CumulVar(end_index))
"""
