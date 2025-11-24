from app.models import RoutingConfig


def generate_max_route_distance_block(cfg: RoutingConfig) -> str:
    limit = cfg.constraints.max_route_distance
    if not limit or limit <= 0:
        return ""

    return f"""
# Max route distance constraint
max_route_distance = int({int(limit)})
existing_dims = routing.GetAllDimensionNames()
if "Distance" in existing_dims:
    distance_dimension = routing.GetDimensionOrDie("Distance")
else:
    def distance_callback(from_index: int, to_index: int) -> int:
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return int(dist_matrix[from_node][to_node])

    distance_index = routing.RegisterTransitCallback(distance_callback)
    routing.AddDimension(
        distance_index,
        0,
        max_route_distance,
        True,
        "Distance",
    )
    distance_dimension = routing.GetDimensionOrDie("Distance")

for vehicle_id in range(len(vehicles)):
    distance_dimension.CumulVar(routing.End(vehicle_id)).SetMax(max_route_distance)
"""
