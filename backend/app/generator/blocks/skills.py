from app.models import RoutingConfig


def generate_skills_block(cfg: RoutingConfig) -> str:
    has_location_skills = any(loc.skills for loc in cfg.locations)
    has_allowed = any(loc.allowed_vehicle_ids for loc in cfg.locations)
    if not (has_location_skills or has_allowed):
        return ""

    return """
# Skills and allowed vehicles (allowed_vehicle_ids are vehicle "id" values)
penalty_nodes = {_coerce_int(entry.get("node")) for entry in data.get("penalties") or []}
for loc_idx, loc in enumerate(locations):
    required_skills = set(loc.get("skills") or [])
    allowed_ids = set(loc.get("allowed_vehicle_ids") or [])
    if not (required_skills or allowed_ids) or loc_idx in depot_nodes:
        continue

    permitted = set()
    for v_idx, vehicle in enumerate(vehicles):
        if allowed_ids and vehicle.get("id") not in allowed_ids:
            continue
        if not required_skills.issubset(set(vehicle.get("skills") or [])):
            continue
        permitted.add(v_idx)

    # An optional stop that no vehicle may serve is dropped instead.
    optional = data.get("allow_partial_solution") or loc_idx in penalty_nodes
    if not permitted and not optional:
        raise ValueError(f"No vehicles meet skill/allow-list constraints for node {loc_idx}")
    var = routing.VehicleVar(manager.NodeToIndex(loc_idx))
    for v_idx in range(num_vehicles):
        if v_idx not in permitted:
            var.RemoveValue(v_idx)
"""
