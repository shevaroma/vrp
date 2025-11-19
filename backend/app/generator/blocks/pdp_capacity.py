from ..utils.use_case_detection import detect_use_case


def generate_pdp_capacity_block(cfg):
    if detect_use_case(cfg) != "pdp":
        return ""

    pairs = getattr(cfg, "pickups_deliveries", None) or []
    if not pairs:
        return ""

    return """
# PDP-specific capacity (signed loads)
# pickup → +q, delivery → -q

pdp_demands = [0] * len(locations)

for pd in data.get("pickups_deliveries") or []:
    if isinstance(pd, dict):
        pickup = pd.get("pickup")
        delivery = pd.get("delivery")
    elif isinstance(pd, (list, tuple)) and len(pd) >= 2:
        pickup, delivery = pd[0], pd[1]
    else:
        print("Warning: invalid pickup-delivery pair:", pd)
        continue

    if not isinstance(pickup, int) or not isinstance(delivery, int):
        print("Warning: invalid pickup/delivery indices:", pd)
        continue

    if pickup < 0 or pickup >= len(locations) or delivery < 0 or delivery >= len(locations):
        print("Warning: pickup/delivery index out of range:", pd)
        continue

    # If demand missing, assume 1
    q_raw = locations[pickup].get("demand", 1)
    try:
        q = abs(int(q_raw))
    except Exception:
        q = 1

    pdp_demands[pickup]   = q
    pdp_demands[delivery] = -q

# Create Load dimension only if something nonzero exists
if any(pdp_demands):
    def pdp_load_callback(index):
        node = manager.IndexToNode(index)
        return int(pdp_demands[node])

    load_callback_index = routing.RegisterUnaryTransitCallback(pdp_load_callback)

    vehicle_caps: list[int] = []
    for vehicle in vehicles:
        raw_cap = vehicle.get("capacity", 0)
        if raw_cap is None:
            vehicle_caps.append(10**9)
            continue
        if isinstance(raw_cap, bool):
            raise ValueError(f"Invalid vehicle capacity value: {raw_cap!r}")
        if isinstance(raw_cap, (int, float)):
            cap_val = int(raw_cap)
        elif isinstance(raw_cap, str):
            text = raw_cap.strip()
            if not text or (text[0] in "+-" and not text[1:].replace(".", "", 1).isdigit()):
                raise ValueError(f"Invalid vehicle capacity value: {raw_cap!r}")
            if text.replace(".", "", 1).isdigit() or (
                text[0] in "+-" and text[1:].replace(".", "", 1).isdigit()
            ):
                cap_val = int(float(text))
            else:
                raise ValueError(f"Invalid vehicle capacity value: {raw_cap!r}")
        else:
            raise ValueError(f"Invalid vehicle capacity value: {raw_cap!r}")
        vehicle_caps.append(cap_val)

    dim_names = list(routing.GetAllDimensionNames())
    if "Load" in dim_names:
        load_dim = routing.GetDimensionOrDie("Load")
    else:
        routing.AddDimensionWithVehicleCapacity(
            load_callback_index,
            0,              # no slack
            vehicle_caps,   # capacity per vehicle
            True,           # start at zero
            "Load",
        )
        load_dim = routing.GetDimensionOrDie("Load")

    for vid in range(len(vehicles)):
        load_dim.CumulVar(routing.End(vid)).SetMax(vehicle_caps[vid])
"""
