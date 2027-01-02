from app.models import RoutingConfig


def generate_overtime_block(cfg: RoutingConfig) -> str:
    if not any(vehicle.overtime for vehicle in cfg.vehicles):
        return ""

    return """
# Overtime: route time that is allowed, but costs extra
duration_dimension = ensure_duration_dimension()
for vehicle_id, vehicle in enumerate(vehicles):
    if overtime := vehicle.get("overtime"):
        duration_dimension.SetCumulVarSoftUpperBound(
            routing.End(vehicle_id), overtime["after"], cost(overtime["cost"])
        )
"""
