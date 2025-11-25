from app.models import RoutingConfig


def generate_resource_constraints_block(cfg: RoutingConfig) -> str:
    if not cfg.resources:
        return ""

    return """
# Resource constraint
resource_cfg = data.get("resources") or {}

usage = list(resource_cfg.get("usage") or [])
capacities = list(resource_cfg.get("capacities") or [])
name = resource_cfg.get("name") or "Resource"

if len(usage) != len(locations):
    raise ValueError(
        f"Resource usage length {len(usage)} does not match locations {len(locations)}"
    )
if len(capacities) != len(vehicles):
    raise ValueError(
        f"Resource capacities length {len(capacities)} does not match vehicles {len(vehicles)}"
    )

def resource_callback(index: int) -> int:
    node = manager.IndexToNode(index)
    return int(usage[node])

existing_dims = routing.GetAllDimensionNames()
if name in existing_dims:
    resource_dim = routing.GetDimensionOrDie(name)
else:
    resource_index = routing.RegisterUnaryTransitCallback(resource_callback)
    routing.AddDimensionWithVehicleCapacity(
        resource_index,
        0,
        [int(cap) for cap in capacities],
        True,
        name,
    )
    resource_dim = routing.GetDimensionOrDie(name)
"""
