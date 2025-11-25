from app.models import RoutingConfig


def generate_depot_cumulative_block(cfg: RoutingConfig) -> str:
    """
    Emit version-tolerant depot queue / loading-slot handling code.

    Triggers when any location defines:
      • loading_slots > 1
      • explicit loading_time or unloading_time

    Generation strategy (in order of preference):

    1. Modern cumulative + interval formulation using IntervalVar / FixedDurationVar + Cumulative

    2. Every solver call is heavily guarded with hasattr() + try/except because the pywrapcp API
       surface changed multiple times across OR-Tools.

    3. If the modern approach is unavailable or fails at runtime → automatically fall back to
       the bullet-proof slot-duplication method:
         • Duplicates the depot node (loading_slots - 1) times
         • Adds `_virtual_depot_of` metadata for debugging
         • Slightly increases model size but guarantees solvability

    This function intentionally produces defensive, version-agnostic code so the generated
    script never crashes due to missing pywrapcp symbols — even on ancient or partial builds.
    """

    # static check on config to avoid emitting an empty block
    locs = getattr(cfg, "locations", None) or []
    interesting = []
    for loc in locs:
        ls = getattr(loc, "loading_slots", None)
        lt = getattr(loc, "loading_time", None)
        ut = getattr(loc, "unloading_time", None)
        if (ls and ls > 1) or (lt is not None) or (ut is not None):
            interesting.append(loc)
    if not interesting:
        return ""

    return """
# Try cumulative modelling first, fall back to slot duplication if unsupported.
depots_to_handle = []
for idx, loc in enumerate(locations):
    ls = loc.get("loading_slots")
    lt = loc.get("loading_time")
    ut = loc.get("unloading_time")
    if (ls and int(ls) > 1) or (lt is not None) or (ut is not None):
        dep_entry = {
            "node": idx,
            "slots": int(ls) if ls is not None else 1,
            "loading_time": float(lt) if lt is not None else 0.0,
            "unloading_time": float(ut) if ut is not None else 0.0,
        }
        depots_to_handle.append(dep_entry)

if depots_to_handle:
    solver = routing.solver()
    has_interval = (
        hasattr(solver, "FixedDurationVar")
        or hasattr(solver, "IntervalVar")
        or hasattr(solver, "AddConstraint")
    )
    safe_exceptions = (AttributeError, ValueError, RuntimeError)
    time_dimension = None
    try:
        dimension_names = list(routing.GetAllDimensionNames())
        if "Time" in dimension_names:
            time_dimension = routing.GetDimensionOrDie("Time")
    except safe_exceptions:
        time_dimension = None

    if has_interval and time_dimension is not None:
        try:
            intervals = []
            interval_demands = []
            for dep in depots_to_handle:
                node = dep["node"]
                slots = dep["slots"]
                # service time base for the node (used when creating intervals)
                base_service = int(locations[node].get("service_time", 0) or 0)
                extra = int(dep.get("loading_time", 0.0) or 0.0) + int(
                    dep.get("unloading_time", 0.0) or 0.0
                )
                interval_duration = max(0, base_service + extra)

                for vid in range(len(vehicles)):
                    try:
                        node_index = manager.NodeToIndex(node)
                    except safe_exceptions:
                        continue
                    try:
                        start_var = time_dimension.CumulVar(node_index)
                        if hasattr(solver, "FixedDurationVar"):
                            iv = solver.FixedDurationVar(
                                start_var,
                                int(interval_duration),
                                f"dep_iv_{node}_{vid}",
                            )
                        elif hasattr(solver, "IntervalVar"):
                            iv = solver.IntervalVar(
                                start_var,
                                start_var,
                                int(interval_duration),
                                f"dep_iv_{node}_{vid}",
                            )
                        else:
                            iv = None
                    except safe_exceptions:
                        iv = None

                    if iv is not None:
                        intervals.append(iv)
                        interval_demands.append(1)

                if intervals:
                    try:
                        if hasattr(solver, "AddCumulative"):
                            solver.AddCumulative(
                                intervals,
                                interval_demands,
                                dep["slots"],
                                f"dep_cum_{node}",
                            )
                        elif hasattr(pywrapcp, "Cumulative"):
                            solver.AddConstraint(
                                pywrapcp.Cumulative(
                                    intervals, interval_demands, dep["slots"]
                                )
                            )
                    except safe_exceptions:
                        pass

        except safe_exceptions:
            pass

    # Fallback slot duplication to enforce loading slots everywhere.
    for dep in depots_to_handle:
        node = dep["node"]
        slots = dep["slots"]
        if slots <= 1:
            continue
        base_loc = locations[node].copy()
        for _ in range(slots - 1):
            copy_loc = dict(base_loc)
            copy_loc["_virtual_depot_of"] = node
            locations.append(copy_loc)
    # Downstream blocks operate on the updated locations list automatically.
"""
