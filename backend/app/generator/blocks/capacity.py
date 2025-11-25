from app.models import RoutingConfig

from ..utils.use_case_detection import detect_use_case


def generate_capacity_block(cfg: RoutingConfig) -> str:
    if detect_use_case(cfg) != "vrp":
        return ""

    return """
# Capacity constraint (VRP mode)
def _coerce_int(value: Any, *, default: int = 0) -> int:
    if value is None:
        return default
    if isinstance(value, bool):
        raise ValueError(f"Invalid integer-like value: {value!r}")
    if isinstance(value, (int, float)):
        return int(value)
    if isinstance(value, str):
        text = value.strip()
        if not text:
            raise ValueError(f"Invalid integer-like value: {value!r}")
        if text[0] in "+-":
            sign = -1 if text[0] == "-" else 1
            body = text[1:]
        else:
            sign = 1
            body = text
        body_digits = body.replace(".", "", 1)
        if not body_digits.isdigit():
            raise ValueError(f"Invalid integer-like value: {value!r}")
        return int(float(text) * sign)
    raise ValueError(f"Invalid integer-like value: {value!r}")

demands: list[int] = []
for loc in locations:
    demand_value = _coerce_int(loc.get("demand"), default=0)
    if demand_value < 0:
        raise ValueError(
            f"Negative demand detected at location {loc.get('id')}: {demand_value}. "
            "Negative loads are only allowed in PDP mode."
        )
    demands.append(demand_value)

def demand_callback(from_index: int) -> int:
    node = manager.IndexToNode(from_index)
    return demands[node]

demand_callback_index = routing.RegisterUnaryTransitCallback(demand_callback)

vehicle_defs = data.get("vehicles") or []
if not vehicle_defs:
    raise ValueError("Capacity constraint enabled but vehicles list is empty.")

total_demand = max(sum(demands), 0)
vehicle_capacities: list[int] = []
for vehicle in vehicle_defs:
    raw_cap = vehicle.get("capacity")
    if raw_cap is None:
        vehicle_capacities.append(total_demand)
    else:
        capacity_val = _coerce_int(raw_cap)
        if capacity_val < 0:
            raise ValueError(f"Vehicle capacity cannot be negative: {raw_cap!r}")
        vehicle_capacities.append(capacity_val)

routing.AddDimensionWithVehicleCapacity(
    demand_callback_index,
    0,
    vehicle_capacities,
    True,
    "Capacity",
)
"""
