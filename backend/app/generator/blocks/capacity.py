from ..utils.use_case_detection import detect_use_case


def generate_capacity_block(cfg):
    if detect_use_case(cfg) != "vrp":
        return ""

    return """
# Capacity constraints
demands = []
for loc in locations:
    raw = loc.get('demand', 0)

    if raw is None:
        raw = 0

    # demand must be an integer
    try:
        demand = int(raw)
    except Exception:
        raise ValueError(f"Invalid demand value for location {loc.get('id')}: {raw!r}")

    if demand < 0:
        raise ValueError(
            f"Negative demand detected at location {loc.get('id')} ({demand}); "
            "negative loads are only allowed in PDP mode."
        )

    demands.append(demand)


def demand_callback(from_index: int) -> int:
    node = manager.IndexToNode(from_index)
    return demands[node]


demand_callback_index = routing.RegisterUnaryTransitCallback(demand_callback)

vehicle_capacities = []
total_demand = sum(demands)

for v in vehicles:
    cap = v.get("capacity")

    if cap is None:
        # fallback = big enough to carry everything
        vehicle_capacities.append(max(total_demand, 0))
        continue

    try:
        capacity_val = int(cap)
    except Exception:
        raise ValueError(f"Invalid vehicle capacity value: {cap!r}")

    if capacity_val < 0:
        raise ValueError(f"Vehicle capacity cannot be negative: {cap!r}")

    vehicle_capacities.append(capacity_val)

routing.AddDimensionWithVehicleCapacity(
    demand_callback_index,
    0,                  # no slack
    vehicle_capacities,
    True,               # start cumul at zero
    "Capacity",
)
"""
