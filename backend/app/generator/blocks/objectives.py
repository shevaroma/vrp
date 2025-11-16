from textwrap import dedent


def generate_objectives_block(cfg):
    objective = getattr(cfg, "objective", None)
    weights = getattr(objective, "weights", {}) or {}

    if not weights:
        return ""

    lines = []
    lines.append("# Objective functions")

    if "distance" in weights:
        lines.append("# Distance minimization is implicit via arc cost; distance weight ignored.")

    if "vehicles_used" in weights:
        penalty = int(weights["vehicles_used"])
        lines.append(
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

        # No indeting here - append block as raw code
        lines.append(block)

    supported = {"distance", "vehicles_used", "fixed_costs"}
    unknown = [name for name in weights.keys() if name not in supported]
    if unknown:
        lines.append(f"# Unsupported objectives {unknown}; extend generator to implement them.")

    return "\n".join(lines)
