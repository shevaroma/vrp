def generate_max_route_time_block(cfg):
    limit = cfg.constraints.max_route_time
    if not limit:
        return ""
    return f"""
    # Max route time constraint
    max_route_time = int({int(limit)})
    try:
        time_dimension = routing.GetDimensionOrDie("Time")
    except Exception:
        def duration_callback(from_index, to_index):
            from_node = manager.IndexToNode(from_index)
            to_node = manager.IndexToNode(to_index)
            travel = int(dist_matrix[from_node][to_node])
            service = int(locations[from_node].get('service_time', 0) or 0)
            return travel + service

        duration_index = routing.RegisterTransitCallback(duration_callback)
        routing.AddDimension(
            duration_index,
            0,
            max_route_time,
            False,
            "Time",
        )
        time_dimension = routing.GetDimensionOrDie("Time")

    for vehicle_id in range(len(vehicles)):
        time_dimension.CumulVar(routing.End(vehicle_id)).SetMax(max_route_time)
    """
