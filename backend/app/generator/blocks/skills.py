def generate_skills_block(cfg):
    has_location_skills = any(loc.skills for loc in cfg.locations)
    has_vehicle_skills = any(v.skills for v in cfg.vehicles)
    has_allowed = any(loc.allowed_vehicle_ids for loc in cfg.locations)
    if not (has_location_skills or has_vehicle_skills or has_allowed):
        return ""
    return """
    # Skills / allowed vehicles constraints
    for loc_idx, loc in enumerate(cfg['locations']):
        required_skills = set(loc.get('skills') or [])
        allowed_ids = set(loc.get('allowed_vehicle_ids') or [])
        permitted = set()

        for v_idx, vehicle in enumerate(cfg['vehicles']):
            if allowed_ids and v_idx not in allowed_ids:
                continue
            vehicle_skills = set(vehicle.get('skills') or [])
            if required_skills and not required_skills.issubset(vehicle_skills):
                continue
            permitted.add(v_idx)

        if required_skills or allowed_ids:
            if not permitted:
                raise ValueError(f"No vehicles meet skill/allow-list constraints for node {loc_idx}")
            var = routing.VehicleVar(manager.NodeToIndex(loc_idx))
            for v_idx in range(len(cfg['vehicles'])):
                if v_idx not in permitted:
                    var.RemoveValue(v_idx)
    """
