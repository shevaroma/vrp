from app.models import RoutingConfig


def generate_skills_block(cfg: RoutingConfig) -> str:
    has_location_skills = any(getattr(loc, "skills", None) for loc in cfg.locations)
    has_vehicle_skills = any(getattr(v, "skills", None) for v in cfg.vehicles)
    has_allowed = any(
        getattr(loc, "allowed_vehicle_ids", None) for loc in cfg.locations
    )
    if not (has_location_skills or has_vehicle_skills or has_allowed):
        return ""

    return """
# Skills / allowed vehicles constraint
for loc_idx, loc in enumerate(data["locations"]):
    required_skills = set(loc.get("skills") or [])
    allowed_ids = set(loc.get("allowed_vehicle_ids") or [])
    permitted = set()

    for v_idx, vehicle in enumerate(data["vehicles"]):
        v_real_id = vehicle.get("id")
        if allowed_ids and v_real_id not in allowed_ids:
            continue
        vehicle_skills = set(vehicle.get("skills") or [])
        if required_skills and not required_skills.issubset(vehicle_skills):
            continue
        permitted.add(v_idx)

    if required_skills or allowed_ids:
        if not permitted:
            raise ValueError(f"No vehicles meet skill/allow-list constraints for node {loc_idx}")
        var = routing.VehicleVar(manager.NodeToIndex(loc_idx))
        for v_idx in range(len(data["vehicles"])):
            if v_idx not in permitted:
                var.RemoveValue(v_idx)
"""
