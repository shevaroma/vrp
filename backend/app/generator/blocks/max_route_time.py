def generate_max_route_time_block(cfg):
    limit = cfg.constraints.max_route_time
    if not limit or limit <= 0:
        return ""

    return f"""
    # Max route time constraint
    max_route_time = int({int(limit)})

    if routing.HasDimension("Time"):
        # If a Time dimension already exists (e.g. due to time windows), reuse it
        time_dimension = routing.GetDimensionOrDie("Time")
    else:
        # Otherwise, create a new Time dimension based on distance + service time
        def duration_callback(from_index, to_index):
            from_node = manager.IndexToNode(from_index)
            to_node = manager.IndexToNode(to_index)
            travel = int(dist_matrix[from_node][to_node])
            service = int(locations[from_node].get('service_time', 0) or 0)
            return travel + service

        duration_index = routing.RegisterTransitCallback(duration_callback)
        routing.AddDimension(
            duration_index,
            0,  # no slack
            max_route_time,
            False,  # don't force start cumul to zero
            "Time",
        )
        time_dimension = routing.GetDimensionOrDie("Time")

    # Apply maximum allowed route time for each vehicle
    for vehicle_id in range(len(vehicles)):
        time_dimension.CumulVar(routing.End(vehicle_id)).SetMax(max_route_time)
    """
