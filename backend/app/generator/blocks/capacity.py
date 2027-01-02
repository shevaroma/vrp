from .block import Block

BLOCK = Block(
    ("capacity",),
    """
# Capacity: what the stops need or, with pairs, what is on board between pickup and delivery
loads = [_coerce_int(loc.get("demand"), default=0) for loc in locations]
pairs = data.get("pickups_deliveries") or []
paired_nodes: set[int] = set()
for pair in pairs:
    pickup, delivery = _node(pair["pickup_id"], "pickup_id"), _node(pair["delivery_id"], "delivery_id")
    load = max(loads[pickup], loads[delivery])
    loads[pickup], loads[delivery] = load, -load
    paired_nodes |= {pickup, delivery}
for node, load in enumerate(loads):
    if node in depot_nodes:
        loads[node] = 0  # demand at start/end nodes doesn't count
    elif pairs and load and node not in paired_nodes:
        raise ValueError(f"{_label(node)} has a `demand`, but is not in a pickup/delivery pair.")
register_limit("capacity", loads, [vehicle.get("capacity") for vehicle in vehicles])
unlimited = sum(load for load in loads if load > 0)
routing.AddDimensionWithVehicleCapacity(
    register_node_transit(loads),
    0,
    [unlimited if v.get("capacity") is None else _coerce_int(v["capacity"]) for v in vehicles],
    True,
    "Capacity",
)
""",
)
