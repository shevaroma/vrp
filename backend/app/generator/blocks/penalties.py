from app.models import RoutingConfig


def generate_penalties_block(cfg: RoutingConfig) -> str:
    if not cfg.penalties and not cfg.allow_partial_solution:
        return ""

    return """
# Optional visits (allow_partial_solution makes every stop optional)
for entry in data.get("penalties") or []:
    node = _node(entry.get("location_id"), "penalty location_id")
    penalty_value = _coerce_int(entry.get("penalty"))
    if penalty_value <= 0:
        raise ValueError(f"Penalty for {_label(node)} must be positive.")
    drop_penalties[node] = penalty_value

# Halves of a pair are dropped together, so a penalty on either makes both optional.
for pd in data.get("pickups_deliveries") or []:
    pair = [_node(pd.get(key), key) for key in ("pickup_id", "delivery_id")]
    if any(node in drop_penalties for node in pair):
        for node in pair:
            drop_penalties.setdefault(node, 0)

if data.get("allow_partial_solution"):
    # Bound on any full solution's objective, so dropping a node always costs more.
    def weight(name: str) -> float:
        return float(objective_weights.get(name, 0) or 0)

    usage = [_coerce_int(u) for u in ((data.get("resources") or {}).get("usage") or [])]
    full_solution_bound = (
        max_arc * max(distance_weight, 0.0) * (num_locations + num_vehicles)
        + sum(
            weight("vehicles_used") + weight("fixed_costs") * float(v.get("fixed_cost") or 0)
            for v in vehicles
        )
        + weight("total_time") * num_vehicles * horizon
        + weight("minimize_max_route") * max(horizon, distance_horizon)
        + weight("resource_usage") * sum(max(u, 0) for u in usage)
        + weight("tardiness") * horizon * (num_locations + 2 * num_vehicles)
    )
    # Keep the sum of all penalties within OR-Tools' int64 objective.
    default_drop_penalty = min(math.ceil(full_solution_bound) + 1, 2**62 // max(1, num_locations))
    for node in range(num_locations):
        if node not in depot_nodes:
            drop_penalties.setdefault(node, default_drop_penalty)

for node, penalty_value in drop_penalties.items():
    routing.AddDisjunction([visit_index(node, "penalty location_id")], penalty_value)
"""
