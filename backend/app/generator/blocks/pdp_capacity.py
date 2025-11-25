from app.models import RoutingConfig

from ..utils.use_case_detection import detect_use_case


def generate_pdp_capacity_block(cfg: RoutingConfig) -> str:
    if detect_use_case(cfg) != "pdp":
        return ""

    pairs = getattr(cfg, "pickups_deliveries", None) or []
    if not pairs:
        return ""

    return """
# PDP-specific capacity (signed loads)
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
        try:
            return int(float(text))
        except ValueError as exc:
            raise ValueError(f"Invalid integer-like value: {value!r}") from exc
    raise ValueError(f"Invalid integer-like value: {value!r}")

pdp_demands = [0] * len(locations)

for pd in data.get("pickups_deliveries") or []:
    if isinstance(pd, dict):
        pickup = pd.get("pickup")
        delivery = pd.get("delivery")
    elif isinstance(pd, (list, tuple)) and len(pd) >= 2:
        pickup, delivery = pd[0], pd[1]
    else:
        raise ValueError(f"Invalid pickup-delivery pair: {pd!r}")

    if not isinstance(pickup, int) or not isinstance(delivery, int):
        raise ValueError(f"Invalid pickup/delivery indices: {pd!r}")

    if pickup < 0 or pickup >= len(locations) or delivery < 0 or delivery >= len(locations):
        raise ValueError(f"pickup/delivery index out of range: {pd!r}")

    demand_value = locations[pickup].get("demand", 1)
    load = abs(_coerce_int(demand_value, default=1))
    pdp_demands[pickup] = load
    pdp_demands[delivery] = -load

# Create Load dimension only if something nonzero exists
if any(pdp_demands):
    def pdp_load_callback(index: int) -> int:
        node = manager.IndexToNode(index)
        return pdp_demands[node]

    load_callback_index = routing.RegisterUnaryTransitCallback(pdp_load_callback)

    vehicle_caps: list[int] = []
    for vehicle in vehicles:
        raw_cap = vehicle.get("capacity")
        if raw_cap is None:
            vehicle_caps.append(10**9)
        else:
            vehicle_caps.append(_coerce_int(raw_cap))

    dim_names = list(routing.GetAllDimensionNames())
    if "Load" in dim_names:
        load_dim = routing.GetDimensionOrDie("Load")
    else:
        routing.AddDimensionWithVehicleCapacity(
            load_callback_index,
            0,
            vehicle_caps,
            True,
            "Load",
        )
        load_dim = routing.GetDimensionOrDie("Load")

    for vid, cap in enumerate(vehicle_caps):
        load_dim.CumulVar(routing.End(vid)).SetMax(cap)
"""
