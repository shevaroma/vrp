def generate_resource_constraints_block(cfg):
    if not cfg.resources:
        return ""
    return """
    # Resource constraints (generic dimension)
    _resources = cfg.get('resources') if isinstance(cfg, dict) else getattr(cfg, 'resources', None)
    if _resources:
        usage = list(_resources.get('usage') or [])
        capacities = list(_resources.get('capacities') or [])
        name = _resources.get('name') or 'Resource'

        if len(usage) != len(locations):
            raise ValueError(f"Resource usage length {len(usage)} does not match locations {len(locations)}")
        if len(capacities) != len(vehicles):
            raise ValueError(f"Resource capacities length {len(capacities)} does not match vehicles {len(vehicles)}")

        def resource_callback(index):
            node = manager.IndexToNode(index)
            return int(usage[node])

        # Safe dimension creation
        existing_dims = [d for d in routing.GetAllDimensionNames()]
        if name in existing_dims:
        else:
            resource_index = routing.RegisterUnaryTransitCallback(resource_callback)
            routing.AddDimensionWithVehicleCapacity(
                resource_index,
                0,
                [int(c) for c in capacities],
                True,
                name,
            )
            resource_dim = routing.GetDimensionOrDie(name)
    """
