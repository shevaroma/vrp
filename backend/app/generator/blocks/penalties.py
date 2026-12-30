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
    visit_index(node, "penalty location_id")
    drop_penalties[node] = cost(penalty_value)

# Halves of a pair are dropped together, so a penalty on either makes both optional.
for pd in data.get("pickups_deliveries") or []:
    pair = [_node(pd.get(key), key) for key in ("pickup_id", "delivery_id")]
    if any(node in drop_penalties for node in pair):
        for node in pair:
            drop_penalties.setdefault(node, 0)

if data.get("allow_partial_solution"):
    default_penalty = last_resort_penalty()
    for node in range(num_locations):
        if node not in depot_nodes and node not in drop_penalties:
            drop_penalties[node] = default_penalties[node] = default_penalty
"""
