from typing import Any, Literal
from app.models import RoutingConfig
from collections.abc import Mapping


def _as_data(cfg: RoutingConfig | Mapping[str, Any]) -> dict[str, Any]:
    if hasattr(cfg, "model_dump"):
        return cfg.model_dump(mode="python")
    if isinstance(cfg, Mapping):
        return dict(cfg)
    raise TypeError(f"Unsupported config type {type(cfg)!r}")


def detect_use_case(cfg: RoutingConfig | Mapping[str, Any]) -> Literal["vrp", "pdp"]:
    """
    VRP is only selected ONLY when:
      (1) No pickup-delivery pairs
      (2) Uniform (or absent) service times
      (3) Exactly one depot
      (4) All vehicles start/end at the same depot
      (5) All demands ≥ 0 (pure deliveries, no pickups)
      (6) No extra zero-demand locations that would act as logical depots
    Otherwise -> PDP.
    """

    data = _as_data(cfg)

    locations = data.get("locations", [])
    pickups_deliveries = data.get("pickups_deliveries") or []
    vehicles = data.get("vehicles", [])
    depot_index = data.get("depot_index", 0)

    # (1)
    if pickups_deliveries:
        return "pdp"

    # (2)
    service_times = [
        loc.get("service_time") for loc in locations if loc.get("service_time") is not None
    ]

    if service_times:
        unique_times = {float(t) for t in service_times}
        if len(unique_times) > 1:
            # different service durations -> PDP
            return "pdp"

    # (3)
    depot_ids = set()
    for loc in locations:
        if loc.get("is_depot") is True:
            depot_ids.add(loc["id"])

    # Case 1: explicit depot markers
    if len(depot_ids) > 1:
        return "pdp"

    # Case 2: no explicit markers -> assume depot_index is depot
    # (4) but ensure no vehicles use a different start/end depot
    for v in vehicles:
        start = v.get("start_index", depot_index)
        end = v.get("end_index", depot_index)
        if start != depot_index or end != depot_index:
            # vehicles start/end in multiple places -> PDP
            return "pdp"

    # (5)
    for loc in locations:
        demand = loc.get("demand")
        if demand is None:
            continue
        try:
            demand = float(demand)
        except (ValueError, TypeError):
            return "pdp"

        # negative demand (pickup) -> PDP
        if demand < 0:
            return "pdp"

    # (6)
    zero_demand_non_depot = [
        loc for loc in locations if loc.get("demand", 0) == 0 and loc["id"] != depot_index
    ]

    # multiple zero-demand non-depot points (multi-origin) -> PDP
    if len(zero_demand_non_depot) > 1:
        return "pdp"

    return "vrp"
