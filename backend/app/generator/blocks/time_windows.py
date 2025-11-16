def generate_time_window_block(cfg):
    if not cfg.constraints.time_windows:
        return ""
    return """
    # Time windows constraint
    location_windows = []
    service_times = []
    for loc in locations:
        window = loc.get('time_window')
        if window is None:
            location_windows.append(None)
        else:
            location_windows.append((int(window[0]), int(window[1])))
        service_times.append(int(loc.get('service_time', 0) or 0))

    if not any(location_windows):
        print("Warning: Time windows enabled but no location time_window values provided.")
    else:
        horizon = max(w[1] for w in location_windows if w) + max(service_times or [0])
        if horizon <= 0:
            horizon = 3600 * len(locations)

        def time_callback(from_index, to_index):
            from_node = manager.IndexToNode(from_index)
            to_node = manager.IndexToNode(to_index)
            travel = int(dist_matrix[from_node][to_node])
            service = service_times[from_node]
            return travel + service

        # Safe dimension creation
        existing_dims = routing.GetAllDimensionNames()
        if "Time" in existing_dims:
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
