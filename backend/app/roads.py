"""Real roads for solves in the app: spaced, remembered requests."""

from __future__ import annotations

import threading
import time
from functools import lru_cache
from typing import Any

from app.generator.road_tables import ask_road_server, road_tables

SECONDS_BETWEEN_REQUESTS = 1.0  # the server's rule

Point = tuple[float, float]

_turn = threading.Lock()
_next_request = 0.0


@lru_cache(maxsize=64)
def _ask(service: str, travel_by: str, points: tuple[Point, ...], options: str) -> dict[str, Any]:
    global _next_request
    with _turn:
        time.sleep(max(0.0, _next_request - time.monotonic()))
        _next_request = time.monotonic() + SECONDS_BETWEEN_REQUESTS
    return ask_road_server(service, travel_by, points, options)


def tables(config: dict[str, Any]) -> dict[str, Any]:
    return road_tables(config, _ask)
