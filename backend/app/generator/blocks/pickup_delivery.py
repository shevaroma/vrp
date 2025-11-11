def generate_pickup_delivery_block(cfg):
    if not cfg.pickups_deliveries:
        return ""

    return """
    # Pickups & Deliveries
    # Expected format in config: pickups_deliveries: [{"pickup": idx, "delivery": idx}, ...]
    _pairs = cfg.get('pickups_deliveries') if isinstance(cfg, dict) else getattr(cfg, 'pickups_deliveries', None)
    if _pairs:
        for pd in _pairs:
            pickup_node = pd.get('pickup') if isinstance(pd, dict) else getattr(pd, 'pickup', None)
            delivery_node = pd.get('delivery') if isinstance(pd, dict) else getattr(pd, 'delivery', None)
            if pickup_node is None or delivery_node is None:
                continue
            pickup_index = manager.NodeToIndex(pickup_node)
            delivery_index = manager.NodeToIndex(delivery_node)
            routing.AddPickupAndDelivery(pickup_index, delivery_index)
            # Ensure same vehicle handles both pickup & delivery
            routing.solver().Add(routing.VehicleVar(pickup_index) == routing.VehicleVar(delivery_index))
            # If a Time dimension exists, enforce pickup before delivery
            try:
                time_dim = routing.GetDimensionOrDie('Time')
                routing.solver().Add(time_dim.CumulVar(pickup_index) <= time_dim.CumulVar(delivery_index))
            except Exception:
                # Time dimension not present or other issue: ignore
                pass
    """
