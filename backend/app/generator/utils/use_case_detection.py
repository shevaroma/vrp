from collections.abc import Mapping
from typing import Any, Literal, Protocol, runtime_checkable

from app.models import RoutingConfig


@runtime_checkable
class _SupportsModelDump(Protocol):
    def model_dump(self, *, mode: Literal["python"] | str = ...) -> dict[str, Any]: ...


def _as_data(cfg: RoutingConfig | Mapping[str, Any]) -> dict[str, Any]:
    if isinstance(cfg, _SupportsModelDump):
        return cfg.model_dump(mode="python")
    if isinstance(cfg, Mapping):
        return dict(cfg)
    raise TypeError(f"Unsupported config type {type(cfg)!r}")


def detect_use_case(cfg: RoutingConfig | Mapping[str, Any]) -> Literal["vrp", "pdp"]:
    """
    Decide whether VRP is safe or fallback to PDP.

    VRP selected only if:
      - no pickups_deliveries
      - vehicles start/end at same depot
      - demands are non-negative
      - service times are uniform *except* when differences are due to depot loading/unloading metadata
      - not multiple zero-demand non-depot nodes
    Otherwise -> PDP.
    """
    data = _as_data(cfg)

    locations = data.get("locations", []) or []
    pickups_deliveries = data.get("pickups_deliveries") or []
    vehicles = data.get("vehicles", []) or []
    depot_index = data.get("depot_index", 0)

    # (1) PDP if any explicit pickup-delivery pairs
    if pickups_deliveries:
        return "pdp"

    # (2) service time check — allow depot load/unload metadata to diverge
    base_service_times = []
    for loc in locations:
        st = loc.get("service_time")
        if st is None:
            continue
        has_extra = (loc.get("loading_time") is not None) or (
            loc.get("unloading_time") is not None
        )
        if has_extra:
            # ignore depot-specific extras when deciding VRP vs PDP
            continue
        base_service_times.append(float(st))

    if base_service_times and len(set(base_service_times)) > 1:
        return "pdp"

    # (3) ensure not multiple explicit depot markers
    depot_ids = set()
    for loc in locations:
        if loc.get("is_depot") is True:
            depot_ids.add(loc["id"])
    if len(depot_ids) > 1:
        return "pdp"

    # (4) vehicles must start/end at same depot (single depot VRP)
    for v in vehicles:
        start = v.get("start_index", depot_index)
        end = v.get("end_index", depot_index)
        if start != depot_index or end != depot_index:
            return "pdp"

    # (5) demands: deliveries only (>= 0)
    for loc in locations:
        if "demand" not in loc:
            continue
        try:
            if float(loc["demand"]) < 0:
                return "pdp"
        except (TypeError, ValueError):
            return "pdp"

    # (6) multiple zero-demand non-depot nodes -> PDP
    zero_demand_non_depot = [
        loc
        for loc in locations
        if (loc.get("demand", 0) == 0) and (loc.get("id") != depot_index)
    ]
    if len(zero_demand_non_depot) > 1:
        return "pdp"

    return "vrp"
