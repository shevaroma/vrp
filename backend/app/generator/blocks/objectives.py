from textwrap import dedent

from app.models import RoutingConfig


def generate_objectives_block(cfg: RoutingConfig) -> str:
    objective = getattr(cfg, "objective", None)
    weights = getattr(objective, "weights", {}) or {}

    if not weights:
        return ""

    distance_note = "distance" in weights
    segments: list[str] = []

    if "vehicles_used" in weights:
        penalty = int(weights["vehicles_used"])
        segments.append(
            f"routing.SetFixedCostOfAllVehicles({penalty})  # penalize each active vehicle"
        )

    if "fixed_costs" in weights:
        multiplier = float(weights["fixed_costs"])

        block = dedent(
            """
for vidx, vehicle in enumerate(vehicles):
    base_cost = vehicle.get("fixed_cost", 0) or 0
    scaled = int(base_cost * MULT)
    routing.SetFixedCostOfVehicle(scaled, vidx)
"""
        ).replace("MULT", str(multiplier))

        segments.append(block)

    if "total_time" in weights:
        weight = max(1, int(weights["total_time"]))
        block = dedent(
            """
dim_names = list(routing.GetAllDimensionNames())
if "Time" in dim_names:
    time_dimension = routing.GetDimensionOrDie("Time")
    for vehicle_id in range(len(vehicles)):
        cumul = time_dimension.CumulVar(routing.End(vehicle_id))
        for _ in range(W):
            routing.AddVariableMinimizedByFinalizer(cumul)
else:
    raise ValueError(
        "total_time objective requires a Time dimension; enable time_windows or max_route_time."
    )
"""
        ).replace("W", str(weight))
        segments.append(block)

    if "tardiness" in weights:
        penalty = int(weights["tardiness"])
        block = dedent(
            """
dim_names = list(routing.GetAllDimensionNames())
if "Time" in dim_names:
    time_dimension = routing.GetDimensionOrDie("Time")
    for node_idx, loc in enumerate(locations):
        window = loc.get("time_window")
        if not window:
            continue
        index = manager.NodeToIndex(node_idx)
        time_dimension.SetCumulVarSoftUpperBound(index, int(window[1]), PENALTY)
else:
    raise ValueError(
        "tardiness objective requires time_windows or another Time dimension source."
    )
"""
        ).replace("PENALTY", str(penalty))
        segments.append(block)

    if "resource_usage" in weights:
        weight = max(1, int(weights["resource_usage"]))
        block = dedent(
            """
resource_cfg = data.get("resources") or {}
if resource_cfg:
    resource_name = resource_cfg.get("name") or "Resource"
    dim_names = list(routing.GetAllDimensionNames())
    if resource_name in dim_names:
        resource_dim = routing.GetDimensionOrDie(resource_name)
        for vehicle_id in range(len(vehicles)):
            cumul = resource_dim.CumulVar(routing.End(vehicle_id))
            for _ in range(W):
                routing.AddVariableMinimizedByFinalizer(cumul)
    else:
        raise ValueError("resource_usage objective requires the resource dimension to be generated.")
"""
        ).replace("W", str(weight))
        segments.append(block)

    if "minimize_max_route" in weights:
        coeff = max(1, int(weights["minimize_max_route"]))
        block = dedent(
            """
dim_names = list(routing.GetAllDimensionNames())
if "Time" in dim_names:
    span_dim = routing.GetDimensionOrDie("Time")
    span_dim.SetGlobalSpanCostCoefficient(COEFF)
elif "Distance" in dim_names:
    span_dim = routing.GetDimensionOrDie("Distance")
    span_dim.SetGlobalSpanCostCoefficient(COEFF)
else:
    raise ValueError("minimize_max_route objective requires a Time or Distance dimension.")
"""
        ).replace("COEFF", str(coeff))
        segments.append(block)

    supported = {
        "distance",
        "fixed_costs",
        "minimize_max_route",
        "resource_usage",
        "tardiness",
        "total_time",
        "vehicles_used",
    }
    unknown = [name for name in weights.keys() if name not in supported]
    if unknown:
        segments.append(
            f"# Unsupported objectives {unknown}; extend generator to implement them."
        )

    if not segments:
        return ""

    lines = ["# Objective functions"]
    if distance_note:
        lines.append(
            "# Distance minimization is implicit via arc cost; distance weight ignored."
        )

    lines.extend(segments)
    return "\n".join(lines)
