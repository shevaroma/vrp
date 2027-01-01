from app.models import RoutingConfig


def generate_keep_apart_block(cfg: RoutingConfig) -> str:
    if not cfg.keep_apart:
        return ""

    return """
# Goods kept apart: never on the same route
stops_with: dict[str, list[int]] = {}
for node, loc in enumerate(locations):
    if loc.get("goods") and node not in depot_nodes:
        stops_with.setdefault(loc["goods"], []).append(manager.NodeToIndex(node))
# OR-Tools can crash on a kind of goods that no stop has.
apart = [pair for pair in data.get("keep_apart") or [] if all(kind in stops_with for kind in pair)]
kinds = sorted({kind for pair in apart for kind in pair})
for number, kind in enumerate(kinds):
    for index in stops_with[kind]:
        routing.SetVisitType(index, number, routing.TYPE_ADDED_TO_VEHICLE)
for first, second in apart:
    routing.AddHardTypeIncompatibility(kinds.index(first), kinds.index(second))
"""
