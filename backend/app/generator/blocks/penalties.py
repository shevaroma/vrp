from app.models import RoutingConfig


def generate_penalties_block(cfg: RoutingConfig) -> str:
    if not cfg.penalties and not cfg.allow_partial_solution:
        return ""

    return """
# Optional visits: listed nodes may be dropped for their penalty; with
# allow_partial_solution every other non-depot node may be dropped too.
drop_penalties: dict[int, int] = {}
for entry in data.get("penalties") or []:
    node = _node(entry.get("node"), "penalty node")
    penalty_value = _coerce_int(entry.get("penalty"))
    if penalty_value <= 0:
        raise ValueError(f"Penalty for node {node} must be positive.")
    drop_penalties[node] = penalty_value

if data.get("allow_partial_solution"):
    # Upper bound on the objective of ANY solution that serves every node. A drop
    # penalty above it makes every solution with a dropped node costlier than every
    # full solution, so nodes are dropped only when serving all of them is infeasible.
    def weight(name: str) -> float:
        return float(objective_weights.get(name, 0) or 0)

    usage = [_coerce_int(u) for u in ((data.get("resources") or {}).get("usage") or [])]
    full_solution_bound = (
        # every arc of every route
        max_arc * max(distance_weight, 0.0) * (num_locations + num_vehicles)
        # every vehicle's fixed cost
        + sum(
            weight("vehicles_used") + weight("fixed_costs") * float(v.get("fixed_cost") or 0)
            for v in vehicles
        )
        # span costs: each route's duration, the longest route, total resource use
        + weight("total_time") * num_vehicles * horizon
        + weight("minimize_max_route") * max(horizon, distance_horizon)
        + weight("resource_usage") * sum(max(u, 0) for u in usage)
        # lateness at every visit, vehicle start and vehicle end
        + weight("tardiness") * horizon * (num_locations + 2 * num_vehicles)
    )
    # Cap so the sum of all penalties still fits OR-Tools' int64 objective.
    default_drop_penalty = min(math.ceil(full_solution_bound) + 1, 2**62 // max(1, num_locations))
    for node in range(num_locations):
        if node not in depot_nodes:
            drop_penalties.setdefault(node, default_drop_penalty)

for node, penalty_value in drop_penalties.items():
    routing.AddDisjunction([visit_index(node, "penalty node")], penalty_value)
"""
