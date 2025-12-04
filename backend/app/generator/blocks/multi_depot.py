from app.models import RoutingConfig

from ..utils.use_case_detection import detect_use_case


def generate_multi_depot_block(cfg: RoutingConfig) -> str:
    if detect_use_case(cfg) != "vrp":
        return ""

    start_indices = [v.start_index for v in cfg.vehicles if v.start_index is not None]
    end_indices = [v.end_index for v in cfg.vehicles if v.end_index is not None]
    if len(set(start_indices)) <= 1 and len(set(end_indices)) <= 1:
        return ""

    return """
# Multi-depot configuration constraint
default_depot = depot_index
starts = []
ends = []
for vehicle in vehicles:
    starts.append(vehicle.get("start_index", default_depot))
    ends.append(vehicle.get("end_index", default_depot))
manager = pywrapcp.RoutingIndexManager(len(locations), len(vehicles), starts, ends)
routing = pywrapcp.RoutingModel(manager)
"""
