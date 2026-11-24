from app.models import RoutingConfig


def generate_penalties_block(cfg: RoutingConfig) -> str:
    if not cfg.penalties and not cfg.allow_partial_solution:
        return ""

    return """
# Optional visits: listed nodes may be dropped for their penalty; with
# allow_partial_solution every other non-depot node may be dropped for a large default.
drop_penalties: dict[int, int] = {}
for entry in data.get("penalties") or []:
    node = _node(entry.get("node"), "penalty node")
    penalty_value = _coerce_int(entry.get("penalty"))
    if penalty_value <= 0:
        raise ValueError(f"Penalty for node {node} must be positive.")
    drop_penalties[node] = penalty_value

if data.get("allow_partial_solution"):
    max_fixed_cost = max(
        (float(v.get("fixed_cost") or 0) for v in vehicles), default=0.0
    ) * float(objective_weights.get("fixed_costs", 0))
    # Larger than the cost of serving any single node, so nodes are dropped
    # only when the model would otherwise be infeasible.
    default_drop_penalty = round(
        100
        * (
            2 * max_arc * max(distance_weight, 1.0)
            + float(objective_weights.get("vehicles_used", 0))
            + max_fixed_cost
            + 1
        )
    )
    for node in range(num_locations):
        if node not in depot_nodes:
            drop_penalties.setdefault(node, default_drop_penalty)

for node, penalty_value in drop_penalties.items():
    routing.AddDisjunction([visit_index(node, "penalty node")], penalty_value)
"""
