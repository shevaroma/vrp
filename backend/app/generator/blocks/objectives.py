def generate_objectives_block(cfg):
    objective = getattr(cfg, "objective", None)
    weights = getattr(objective, "weights", {}) or {}
    lines = ["# Objectives configuration"]

    if "distance" in weights:
        lines.append(
            "# Distance objective is already the default arc cost in OR-Tools RoutingModel."
        )

    if "vehicles_used" in weights:
        value = int(weights["vehicles_used"])
        lines.append(
            f"routing.SetFixedCostOfAllVehicles({value})  # penalise each active vehicle with weight {value}"
        )

    if "fixed_costs" in weights:
        multiplier = weights["fixed_costs"]
        lines.extend(
            [
                "# Apply vehicle-specific fixed costs scaled by the configured weight.",
                "for vidx, vehicle in enumerate(vehicles):",
                f"    fixed_cost = int((vehicle.get('fixed_cost', 0) or 0) * {multiplier})",
                "    routing.SetFixedCostOfVehicle(fixed_cost, vidx)",
            ]
        )

    supported = {"distance", "vehicles_used", "fixed_costs"}
    unknown = [name for name in weights.keys() if name not in supported]
    if unknown:
        lines.append(
            f"# TODO: Unsupported objective weights {unknown} – extend solver logic if needed."
        )

    # return "\n    ".join(lines)
    return "\n".join(lines)
