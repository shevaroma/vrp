from app.models import RoutingConfig


def generate_resource_constraints_block(cfg: RoutingConfig) -> str:
    if not cfg.resources:
        return ""

    return """
# Custom resource
resource_cfg = data.get("resources") or {}
resource_usage = [_coerce_int(u) for u in resource_cfg.get("usage") or []]
resource_capacities = [_coerce_int(c) for c in resource_cfg.get("capacities") or []]
resource_name = resource_cfg.get("name") or "Resource"

if len(resource_usage) != num_locations:
    raise ValueError(
        f"Resource usage length {len(resource_usage)} does not match locations {num_locations}"
    )
if len(resource_capacities) != num_vehicles:
    raise ValueError(
        f"Resource capacities length {len(resource_capacities)} does not match vehicles {num_vehicles}"
    )
if min(resource_capacities) < 0:
    raise ValueError("Resource capacities cannot be negative.")

resource_index = routing.RegisterUnaryTransitVector(resource_usage)
routing.AddDimensionWithVehicleCapacity(
    resource_index,
    0,
    resource_capacities,
    True,
    resource_name,
)
"""
