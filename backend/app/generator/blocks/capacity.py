def generate_capacity_block(cfg):
    if not cfg.constraints.capacity:
        return ""
    return """
    # Capacity constraints
    demands = [int(loc.get('demand', 0) or 0) for loc in locations]

    def demand_callback(from_index):
        node = manager.IndexToNode(from_index)
        return demands[node]

    demand_callback_index = routing.RegisterUnaryTransitCallback(demand_callback)

    vehicle_capacities = []
    for vehicle in cfg['vehicles']:
        cap = vehicle.get('capacity')
        if cap is None:
            vehicle_capacities.append(max(sum(demands), 0))
        else:
            vehicle_capacities.append(int(cap))
    routing.AddDimensionWithVehicleCapacity(
        demand_callback_index,
        0,
        vehicle_capacities,
        True,
        "Capacity",
    )
    """
