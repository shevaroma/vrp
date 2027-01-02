"""Checks which settings of a configuration take effect. The generated script contains this source."""

from __future__ import annotations

import inspect
from typing import Any


def used_settings(data: dict[str, Any]) -> list[str]:
    """Settings in use that need their own code in the generated script."""
    locations, vehicles = data.get("locations") or [], data.get("vehicles") or []
    constraints = data.get("constraints") or {}
    weights = (data.get("objective") or {}).get("weights") or {}
    checks = {
        "capacity": constraints.get("capacity"),
        "time_windows": constraints.get("time_windows"),
        "pickups_deliveries": data.get("pickups_deliveries"),
        "max_ride_time": any(
            pair.get("max_ride_time") for pair in data.get("pickups_deliveries") or []
        ),
        "last_in_first_out": constraints.get("last_in_first_out")
        and data.get("pickups_deliveries"),
        "resources": data.get("resources"),
        "penalties or allow_partial_solution": data.get("penalties")
        or data.get("allow_partial_solution"),
        "skills or allowed_vehicle_ids": any(
            loc.get("skills") or loc.get("allowed_vehicle_ids") for loc in locations
        ),
        "keep_apart": data.get("keep_apart"),
        "breaks": any(v.get("breaks") for v in vehicles),
        "break_after": any(v.get("break_after") for v in vehicles),
        "overtime": any(v.get("overtime") for v in vehicles),
        "loading_slots": any(
            loc.get("loading_slots") and (loc.get("loading_time") or loc.get("unloading_time"))
            for loc in locations
        ),
        "vehicles_used or fixed_costs weight": weights.get("vehicles_used")
        or weights.get("fixed_costs"),
    }
    for name in ("max_route_distance", "max_route_time"):
        checks[name] = constraints.get(name) or any(v.get(name) for v in vehicles)
    for name in ("total_time", "resource_usage", "minimize_max_route"):
        checks[f"{name} weight"] = weights.get(name)
    return [name for name, used in checks.items() if used]


def setting_warnings(data: dict[str, Any], included: list[str]) -> list[str]:
    """Settings that change nothing, or do something else than they seem to."""
    locations, vehicles = data.get("locations") or [], data.get("vehicles") or []
    constraints = data.get("constraints") or {}
    weights = (data.get("objective") or {}).get("weights") or {}
    used = used_settings(data)
    by_id = {str(loc.get("id")): loc for loc in locations}

    def label(location_id: Any) -> str:
        name = by_id.get(str(location_id), {}).get("name")
        return f"location {location_id} ({name})" if name else f"location {location_id}"

    def labels(found: list[dict[str, Any]]) -> str:
        shown = ", ".join(label(loc["id"]) for loc in found[:3])
        return f"{shown} and {len(found) - 3} more" if len(found) > 3 else shown

    def code(name: str) -> str:
        return " ".join(word if word in {"or", "weight"} else f"`{word}`" for word in name.split())

    warnings = [
        f"This script was generated without {code(name)}, so it ignores that setting. "
        "Download the script again."
        for name in used
        if name not in included
    ]
    if any(v.get("fixed_cost") for v in vehicles) and not weights.get("fixed_costs"):
        warnings.append("Vehicle fixed costs have no effect without a `fixed_costs` weight.")
    if "capacity" not in constraints and any(v.get("capacity") is not None for v in vehicles):
        warnings.append(
            "Vehicle capacities have no effect unless `constraints.capacity` is `true`."
        )
    has_windows = any(loc.get("time_window") for loc in locations)
    if "time_windows" not in constraints and has_windows:
        warnings.append("Time windows have no effect unless `constraints.time_windows` is `true`.")
    if constraints.get("time_windows") and not has_windows:
        warnings.append("Time windows are on, but no location has one.")
    if constraints.get("last_in_first_out") and not data.get("pickups_deliveries"):
        warnings.append("`last_in_first_out` has no effect without `pickups_deliveries`.")
    metric = data.get("distance_metric")
    if metric in {"matrix", "roads"} and (data.get("distance_scale") or 1) != 1:
        source = "real roads" if metric == "roads" else "a distance matrix"
        warnings.append(f"The distance scale has no effect with {source}.")
    if data.get("road_options") and metric != "roads":
        warnings.append("`road_options` have no effect unless `distance_metric` is `roads`.")

    time_users = {"time_windows", "breaks", "max_route_time", "max_ride_time", "loading_slots"}
    time_users |= {"break_after", "overtime", "total_time weight", "minimize_max_route weight"}
    if not time_users & set(used):
        times = [
            name
            for name in ("service_time", "loading_time", "unloading_time")
            if any(loc.get(name) for loc in locations)
        ] + (["time_matrix"] if data.get("time_matrix") else [])
        if times:
            warnings.append(
                f"No setting uses time, so there is no effect from: {', '.join(map(code, times))}."
            )

    for name, key in (("break_after", "work_time"), ("overtime", "after")):
        needless = []
        for vehicle in vehicles:
            own = vehicle.get("max_route_time")
            limit = constraints.get("max_route_time") if own is None else own
            if limit and vehicle.get(name) and limit <= (vehicle[name].get(key) or 0):
                needless.append(str(vehicle.get("id")))
        if needless:
            shown = ", ".join(needless[:3])
            more = f" and {len(needless) - 3} more" if len(needless) > 3 else ""
            warnings.append(
                f"`{name}` has no effect for vehicle{'s' * (len(needless) > 1)} {shown}{more}, "
                f"because the longest route time isn't above `{key}`."
            )

    if anyone := [loc for loc in locations if loc.get("allowed_vehicle_ids") == []]:
        warnings.append(f"An empty `allowed_vehicle_ids` allows every vehicle: {labels(anyone)}.")

    on_stops = {loc["goods"] for loc in locations if loc.get("goods")}
    apart = {kind for pair in data.get("keep_apart") or [] for kind in pair}
    if on_stops and not apart:
        warnings.append("Goods have no effect unless `keep_apart` says which to keep apart.")
    if missing := sorted(apart - on_stops):
        shown = ", ".join(f"`{kind}`" for kind in missing)
        warnings.append(f"`keep_apart` names goods that no location has: {shown}.")

    ends = [v.get(key) for v in vehicles for key in ("start_id", "end_id")]
    if locations and None not in ends:
        used_ends = {str(end) for end in ends}
        depot_id, first = data.get("depot_id"), locations[0].get("id")
        if depot_id is not None and str(depot_id) not in used_ends:
            warnings.append(f"No vehicle uses the depot, {label(depot_id)}, so it isn't visited.")
        elif depot_id is None and str(first) not in used_ends:
            warnings.append(
                f"No vehicle starts or ends at the first location, {label(first)}, so it is "
                "visited as a stop. To leave it out, set it as `depot_id`."
            )

    demand = {key: loc.get("demand") or 0 for key, loc in by_id.items()}
    pairs = data.get("pickups_deliveries") or []
    uneven = [
        by_id[str(pair.get("pickup_id"))]
        for pair in pairs
        if demand.get(str(pair.get("pickup_id"))) != demand.get(str(pair.get("delivery_id")))
        and str(pair.get("pickup_id")) in by_id
    ]
    if "capacity" in used and uneven:
        warnings.append(
            "A pickup and its delivery have different demands, so the larger counts for both: "
            f"{labels(uneven)}."
        )

    usage = (data.get("resources") or {}).get("usage") or []
    default_end = data.get("depot_id")
    if default_end is None:
        default_end = (locations or [{}])[0].get("id")
    start_ids = {str(default_end if v.get("start_id") is None else v["start_id"]) for v in vehicles}
    start_usage = any(
        u and str(loc.get("id")) in start_ids for loc, u in zip(locations, usage, strict=False)
    )
    if (
        "resource_usage weight" in used
        and "penalties or allow_partial_solution" not in used
        and not start_usage
    ):
        warnings.append(
            "The `resource_usage` weight doesn't change the routes, because every stop must be "
            "served and uses the same amount on any route."
        )
    return warnings


SOURCE = f"{inspect.getsource(used_settings)}\n\n{inspect.getsource(setting_warnings)}"
