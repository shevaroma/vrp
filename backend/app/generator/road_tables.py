"""Road distances and times from OSRM. The generated script contains this source."""

from __future__ import annotations

import http.client
import inspect
import json
import os
import urllib.error
import urllib.request
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

MAX_ROAD_LOCATIONS = 100  # the server's limit for one table
ROAD_SERVER = os.environ.get("ROAD_SERVER", "https://routing.openstreetmap.de")


class RoadServerError(ValueError):
    """The road server is down, busy, or sent something unexpected."""


def ask_road_server(
    service: str, travel_by: str, points: Sequence[tuple[float, float]], options: str
) -> dict[str, Any]:
    # A free public server for light use: at most one request a second, and ten a minute on average.
    # Rules: https://routing.openstreetmap.de/about.html
    coordinates = ";".join(f"{x:.6f},{y:.6f}" for x, y in points)
    request = urllib.request.Request(
        f"{ROAD_SERVER}/routed-{travel_by}/{service}/v1/driving/{coordinates}?{options}",
        headers={"User-Agent": "VRP-Builder"},
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            reply = json.load(response)
    except urllib.error.HTTPError as exc:
        raise RoadServerError(
            f"The road server ({ROAD_SERVER}) refused the request ({exc.code}). "
            "Try again in a minute, or use straight lines (haversine)."
        ) from None
    except (OSError, ValueError, http.client.HTTPException):
        raise RoadServerError(
            f"The road server ({ROAD_SERVER}) could not be reached. Check your "
            "internet connection, try again in a minute, or use straight lines (haversine)."
        ) from None
    if not isinstance(reply, dict) or reply.get("code") != "Ok":
        raise RoadServerError(f"The road server ({ROAD_SERVER}) sent no usable answer.")
    return reply


def road_tables(
    data: dict[str, Any], ask: Callable[..., dict[str, Any]] | None = None
) -> dict[str, Any]:
    """Distances in meters and, if there is a time unit, times between all locations."""
    locations, options = data.get("locations") or [], data.get("road_options") or {}
    travel_by, unit = options.get("travel_by") or "car", options.get("time_unit")
    seconds = {"seconds": 1, "minutes": 60, "hours": 3600}
    if unit and unit not in seconds:
        raise ValueError(f"time_unit must be one of {', '.join(seconds)}, got {unit!r}.")
    if len(locations) > MAX_ROAD_LOCATIONS:
        raise ValueError(
            f"Real roads work with up to {MAX_ROAD_LOCATIONS} locations (got {len(locations)})."
        )

    def label(node: int) -> str:
        loc = locations[node]
        return (
            f"location {loc['id']} ({loc['name']})" if loc.get("name") else f"location {loc['id']}"
        )

    points = []
    for node, loc in enumerate(locations):
        if loc.get("x") is None or loc.get("y") is None:
            raise ValueError(f"{label(node)} needs x and y for real roads.")
        points.append((float(loc["x"]), float(loc["y"])))
    if len(points) < 2:
        return {"distance_matrix": [[0]], "time_matrix": [[0]] if unit else None, "warnings": []}

    # A tuple, so that answers can be cached.
    reply = (ask or ask_road_server)(
        "table", travel_by, tuple(points), "annotations=distance,duration"
    )
    # The server moves each point to a road that connects to the others, however far away.
    try:
        offsets = [float(source["distance"]) for source in reply["sources"]]
        tables = [reply["distances"], reply["durations"]]
        sizes = {len(offsets), *map(len, tables), *(len(row) for table in tables for row in table)}
        cells = {type(cell) for table in tables for row in table for cell in row}
        usable = sizes == {len(points)} and cells <= {int, float, type(None)}
    except (KeyError, TypeError, ValueError):
        usable = False
    if not usable:
        raise RoadServerError(f"The road server ({ROAD_SERVER}) sent no usable answer.")
    farthest = max(range(len(offsets)), key=offsets.__getitem__)
    if offsets[farthest] > 10_000:
        raise ValueError(
            f"{label(farthest)} is {offsets[farthest] / 1000:.0f} km from the nearest road that "
            "leads to the other places. Check that x is the longitude and y the latitude, and "
            "that no sea lies in between."
        )
    for table in tables:
        for a, row in enumerate(table):
            if None in row:
                raise ValueError(f"There is no road from {label(a)} to {label(row.index(None))}.")
    return {
        "distance_matrix": [[round(d) for d in row] for row in reply["distances"]],
        "time_matrix": [[round(t / seconds[unit]) for t in row] for row in reply["durations"]]
        if unit
        else None,
        "warnings": [
            f"{label(node)} is {offset:,.0f} m from the nearest road; that part is not counted."
            for node, offset in enumerate(offsets)
            if offset > 500
        ],
    }


SOURCE = "\n\n\n".join([
    f"MAX_ROAD_LOCATIONS = {MAX_ROAD_LOCATIONS}",
    'ROAD_SERVER = os.environ.get("ROAD_SERVER", "https://routing.openstreetmap.de")',
    *(inspect.getsource(item) for item in (RoadServerError, ask_road_server, road_tables)),
])
