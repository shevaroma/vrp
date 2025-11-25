from app.models import RoutingConfig


def generate_penalties_block(cfg: RoutingConfig) -> str:
    if not cfg.penalties:
        return ""

    return """
# Penalties / optional visits constraint
penalties_cfg = data.get("penalties") or []

for entry in penalties_cfg:
    node = entry.get("node")
    penalty = entry.get("penalty")
    if node is None or penalty is None:
        continue

    penalty_value = int(penalty)
    if penalty_value <= 0:
        continue

    index = manager.NodeToIndex(node)
    routing.AddDisjunction([index], penalty_value)
"""
