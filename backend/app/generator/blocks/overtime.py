from .block import Block

BLOCK = Block(
    ("overtime",),
    """
# Overtime: route time that is allowed, but costs extra
duration_dimension = ensure_duration_dimension()
for vehicle_id, vehicle in enumerate(vehicles):
    if overtime := vehicle.get("overtime"):
        duration_dimension.SetCumulVarSoftUpperBound(
            routing.End(vehicle_id), overtime["after"], cost(overtime["cost"])
        )
""",
)
