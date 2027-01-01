"""Real roads: the tables, the checks around them, the API, and the downloaded script."""

from __future__ import annotations

import asyncio
import io
import json
import time
import urllib.error
import urllib.request
from typing import TYPE_CHECKING, Any

import pytest
from fastapi import HTTPException, Request
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import roads
from app.generator.road_tables import RoadServerError, ask_road_server, road_tables
from app.main import app
from app.models import RoutingConfig
from app.routers import solve as solve_router

from . import fake_roads
from .conftest import generate, solve

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator

client = TestClient(app, raise_server_exceptions=False)

PLACES = [
    {"id": 10, "name": "Gare de Lyon", "x": 2.3735, "y": 48.8443},
    {"id": 20, "name": "Notre-Dame", "x": 2.3499, "y": 48.8530},
    {"id": 30, "x": 2.3376, "y": 48.8606},
    {"id": 40, "name": "Sacré-Cœur", "x": 2.3431, "y": 48.8867},
]


def config(**overrides: Any) -> dict[str, Any]:
    return {
        "locations": PLACES,
        "vehicles": [{"id": 1}],
        "distance_metric": "roads",
        "road_options": {"travel_by": "bike", "time_unit": "minutes"},
        "solver_options": {"time_limit_seconds": 2},
        **overrides,
    }


def replying(change: Callable[[dict[str, Any]], None]) -> Callable[..., dict[str, Any]]:
    def ask(*request: Any) -> dict[str, Any]:
        reply = fake_roads.ask(*request)
        change(reply)
        return reply

    return ask


@pytest.fixture
def server(monkeypatch: pytest.MonkeyPatch) -> Iterator[list[str]]:
    """Replaces the real server for the API; lists which services were asked."""
    asked: list[str] = []

    def ask(service: str, *request: Any) -> dict[str, Any]:
        asked.append(service)
        return fake_roads.ask(service, *request)

    monkeypatch.setattr(roads, "ask_road_server", ask)
    monkeypatch.setattr(roads, "SECONDS_BETWEEN_REQUESTS", 0)
    roads._ask.cache_clear()
    yield asked
    roads._ask.cache_clear()


@pytest.mark.parametrize(("unit", "seconds"), [("seconds", 1), ("minutes", 60), ("hours", 3600)])
def test_tables_have_meters_and_the_chosen_time_unit(unit: str, seconds: int) -> None:
    tables = road_tables(config(road_options={"time_unit": unit}), fake_roads.ask)
    there, back = tables["distance_matrix"][0][3], tables["distance_matrix"][3][0]
    assert there == back + 50  # one way is longer
    exact = there / fake_roads.METERS_PER_SECOND / seconds
    assert tables["time_matrix"][0][3] == pytest.approx(exact, abs=0.51)
    assert tables["warnings"] == []


def test_one_location_needs_no_server() -> None:
    result = solve(config(locations=PLACES[:1]))
    assert result["total_distance"] == 0


def test_a_stop_far_from_any_road_is_an_error() -> None:
    # What the server does with swapped coordinates: it moves the points to the nearest road.
    ask = replying(lambda reply: reply["sources"][1].update(distance=231_921))
    with pytest.raises(ValueError, match=r"location 20 \(Notre-Dame\) is 232 km .* longitude"):
        road_tables(config(), ask)


def test_a_stop_off_the_road_is_a_warning() -> None:
    tables = road_tables(
        config(), replying(lambda reply: reply["sources"][2].update(distance=1200))
    )
    assert tables["warnings"] == [
        "The nearest road is 1,200 m from location 30. That part is not counted."
    ]
    assert solve(config(), road_tables=tables)["warnings"] == tables["warnings"]


def test_a_missing_road_is_an_error() -> None:
    def cut(reply: dict[str, Any]) -> None:
        reply["distances"][0][3] = None

    with pytest.raises(ValueError, match=r"no road from location 10 .* to location 40"):
        road_tables(config(), replying(cut))


@pytest.mark.parametrize(
    ("overrides", "message"),
    [
        ({"speed": 300}, "Remove the `speed`"),
        ({"vehicles": [{"id": 1, "speed": 300}]}, "Remove the `speed`"),
        ({"locations": [{"id": 1, "x": 2.3, "y": 48.8}, {"id": 2}]}, "needs `x` and `y`"),
        ({"locations": [{"id": 1, "x": 48.8, "y": 122.3}]}, "needs its longitude"),
        ({"locations": [{"id": i, "x": 2.3, "y": 48.8} for i in range(101)]}, "up to 100"),
        ({"road_options": {"travel_by": "boat"}}, "travel_by"),
        ({"road_options": None, "constraints": {"max_route_time": 60}}, "time_unit"),
        ({"road_options": {}, "objective": {"weights": {"total_time": 1}}}, "time_unit"),
    ],
)
def test_invalid_road_settings(overrides: dict[str, Any], message: str) -> None:
    with pytest.raises(ValidationError, match=message):
        RoutingConfig.model_validate(config(**overrides))


def test_distances_alone_need_no_time_unit() -> None:
    result = solve(config(road_options=None))
    assert result["status"] == "success"
    assert "arrival_times" not in result["routes"][0]


def test_the_longest_route_counts_road_times() -> None:
    vehicles = [{"id": 1}, {"id": 2}]
    result = solve(config(vehicles=vehicles, objective={"weights": {"minimize_max_route": 1}}))
    assert all("arrival_times" in route for route in result["routes"])


def test_a_time_matrix_replaces_road_times() -> None:
    times = [[0 if a == b else 7 for b in range(4)] for a in range(4)]
    result = solve(config(time_matrix=times, constraints={"max_route_time": 100}))
    assert result["routes"][0]["arrival_times"] == [0, 7, 14, 21, 28]


def test_a_time_unit_too_coarse_for_the_trips_is_an_error() -> None:
    result = solve(config(road_options={"time_unit": "hours"}, constraints={"max_route_time": 100}))
    assert result["status"] == "error"
    assert "smaller time unit" in result["message"]


def test_settings_without_effect_on_roads() -> None:
    assert solve(config(distance_scale=10))["warnings"] == [
        "The distance scale has no effect with real roads."
    ]
    straight = config(distance_metric="haversine")
    assert solve(straight)["warnings"] == [
        "`road_options` have no effect unless `distance_metric` is `roads`."
    ]


def test_an_unused_depot_is_left_out() -> None:
    result = solve(config(depot_id=40, vehicles=[{"id": 1, "start_id": 10, "end_id": 10}]))
    assert sorted(result["routes"][0]["location_ids"]) == [10, 10, 20, 30]


def test_app_returns_the_same_plan_as_the_script_plus_lines(server: list[str]) -> None:
    cfg = config(
        locations=[
            *PLACES[:2],
            {**PLACES[2], "allowed_vehicle_ids": [1]},
            {**PLACES[3], "allowed_vehicle_ids": [2]},
        ],
        vehicles=[{"id": 1, "end_id": 20, "max_route_time": 60}, {"id": 2}, {"id": 3}],
    )
    response = client.post("/model/solve", json=cfg)
    assert response.status_code == 200
    result, script = response.json(), solve(cfg)
    assert (result["objective"], result["warnings"]) == (script["objective"], [])

    # Each leg leads from one stop to the next.
    at = {loc["id"]: [loc["x"], loc["y"]] for loc in PLACES}
    used = [route for route in result["routes"] if route["used"]]
    assert len(used) == 2
    for route in used:
        stops = [at[stop] for stop in route["location_ids"]]
        assert [leg[0] for leg in route["path"]] == stops[:-1]
        assert [leg[-1] for leg in route["path"]] == stops[1:]
    assert server == ["table", "route"]


def test_solving_again_asks_the_server_nothing_new(server: list[str]) -> None:
    for limit in (60, 61):
        cfg = config(constraints={"max_route_time": limit})
        assert client.post("/model/solve", json=cfg).status_code == 200
    assert server == ["table", "route"]


def test_requests_are_spaced(server: list[str], monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(roads, "SECONDS_BETWEEN_REQUESTS", 0.2)
    roads.tables(config())
    started = time.monotonic()
    roads.tables(config(locations=PLACES[:3]))
    assert time.monotonic() - started > 0.15
    assert len(server) == 2


@pytest.mark.usefixtures("server")
def test_a_solve_keeps_its_slot_during_the_lookup(monkeypatch: pytest.MonkeyPatch) -> None:
    busy: dict[str, bool] = {}

    def ask(service: str, *request: Any) -> dict[str, Any]:
        busy[service] = solve_router._slots.locked()
        return fake_roads.ask(service, *request)

    monkeypatch.setattr(solve_router, "_slots", asyncio.Semaphore(1))
    monkeypatch.setattr(roads, "ask_road_server", ask)
    assert client.post("/model/solve", json=config()).status_code == 200
    assert busy == {"table": True, "route": False}


def test_a_client_leaving_during_the_lookup_frees_the_slot(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def never(*_args: object) -> dict[str, Any]:
        raise AssertionError("the solver must not start")

    async def leave() -> dict[str, Any]:
        await asyncio.sleep(0.05)
        return {"type": "http.disconnect"}

    async def attempt() -> float:
        started = time.monotonic()
        request = Request({"type": "http", "state": {"op_id": "op"}}, leave)
        with pytest.raises(HTTPException) as error:
            await solve_router.solve(RoutingConfig.model_validate(config()), request)
        assert error.value.status_code == solve_router.CLIENT_CLOSED_REQUEST
        assert not solve_router._slots.locked()
        return time.monotonic() - started

    monkeypatch.setattr(solve_router, "_slots", asyncio.Semaphore(1))
    monkeypatch.setattr(solve_router, "run_solver_script", never)
    monkeypatch.setattr(roads, "tables", lambda _config: time.sleep(1))
    assert asyncio.run(attempt()) < 0.5


@pytest.mark.usefixtures("server")
def test_server_trouble_is_a_502(monkeypatch: pytest.MonkeyPatch) -> None:
    def down(*_request: Any) -> dict[str, Any]:
        raise RoadServerError("The road server could not be reached.")

    monkeypatch.setattr(roads, "ask_road_server", down)
    response = client.post("/model/solve", json=config())
    assert response.status_code == 502
    assert response.json()["detail"]["error"] == "The road server could not be reached."


BROKEN_TABLES: list[Callable[[dict[str, Any]], object]] = [
    lambda reply: reply.pop("sources"),
    lambda reply: reply.pop("durations"),
    lambda reply: reply.update(distances=None),
    lambda reply: reply["distances"].pop(),
    lambda reply: reply["durations"][1].pop(),
    lambda reply: reply["distances"][0].__setitem__(1, "far"),
]


@pytest.mark.usefixtures("server")
@pytest.mark.parametrize("damage", BROKEN_TABLES)
def test_an_incomplete_table_is_server_trouble_and_not_remembered(
    monkeypatch: pytest.MonkeyPatch, damage: Callable[[dict[str, Any]], object]
) -> None:
    with monkeypatch.context() as broken:
        broken.setattr(roads, "ask_road_server", replying(lambda reply: damage(reply)))
        response = client.post("/model/solve", json=config())
        assert response.status_code == 502
        assert "sent no usable answer" in response.json()["detail"]["error"]
    assert client.post("/model/solve", json=config()).json()["status"] == "success"


@pytest.mark.usefixtures("server")
def test_incomplete_lines_keep_the_plan(monkeypatch: pytest.MonkeyPatch) -> None:
    def ask(service: str, *request: Any) -> dict[str, Any]:
        return (
            {"code": "Ok", "routes": []}
            if service == "route"
            else fake_roads.ask(service, *request)
        )

    monkeypatch.setattr(roads, "ask_road_server", ask)
    result = client.post("/model/solve", json=config()).json()
    assert result["status"] == "success"
    assert any("didn't send the lines" in warning for warning in result["warnings"])


@pytest.mark.usefixtures("server")
def test_bad_places_are_a_422(monkeypatch: pytest.MonkeyPatch) -> None:
    ask = replying(lambda reply: reply["sources"][0].update(distance=50_000))
    monkeypatch.setattr(roads, "ask_road_server", ask)
    response = client.post("/model/solve", json=config())
    assert response.status_code == 422
    assert "50 km from the nearest road that leads" in response.json()["detail"]["errors"][0]["msg"]


@pytest.mark.usefixtures("server")
def test_a_plan_without_lines_is_still_a_plan(monkeypatch: pytest.MonkeyPatch) -> None:
    def only_tables(service: str, *request: Any) -> dict[str, Any]:
        if service == "route":
            raise RoadServerError("busy")
        return fake_roads.ask(service, *request)

    monkeypatch.setattr(roads, "ask_road_server", only_tables)
    result = client.post("/model/solve", json=config()).json()
    assert result["status"] == "success"
    assert result["routes"][0]["path"] is None
    assert "straight ones" in result["warnings"][0]


def _http_error(code: int) -> urllib.error.HTTPError:
    return urllib.error.HTTPError("https://example.org", code, "", None, None)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    ("answer", "message"),
    [
        (_http_error(429), r"refused the request \(429\)"),
        (urllib.error.URLError("no network"), "could not be reached"),
        (TimeoutError(), "could not be reached"),
        (io.BytesIO(b"<html>"), "could not be reached"),
        (io.BytesIO(b'{"code": "NoTable"}'), "no usable answer"),
    ],
)
def test_server_errors_are_explained(
    monkeypatch: pytest.MonkeyPatch, answer: Any, message: str
) -> None:
    def urlopen(_request: Any, timeout: float) -> Any:
        assert timeout <= 20
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(urllib.request, "urlopen", urlopen)
    with pytest.raises(RoadServerError, match=message):
        ask_road_server("table", "car", ((2.3, 48.8), (2.4, 48.9)), "")


def test_the_request_names_the_app_and_sends_only_coordinates(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[urllib.request.Request] = []

    def urlopen(request: urllib.request.Request, **_options: Any) -> Any:
        sent.append(request)
        return io.BytesIO(json.dumps({"code": "Ok"}).encode())

    monkeypatch.setattr(urllib.request, "urlopen", urlopen)
    ask_road_server("table", "foot", ((2.3735, 48.8443), (-0.5, 1)), "annotations=distance")
    assert sent[0].full_url == (
        "https://routing.openstreetmap.de/routed-foot/table/v1/driving/"
        "2.373500,48.844300;-0.500000,1.000000?annotations=distance"
    )
    assert sent[0].get_header("User-agent") == "VRP-Builder"


def test_every_script_can_look_up_roads() -> None:
    straight = config(distance_metric="haversine", road_options=None)
    assert solve(straight, raw_cfg=config())["status"] == "success"
    assert "def ask_road_server(" in generate(straight)
