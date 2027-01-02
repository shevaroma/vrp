from __future__ import annotations

import asyncio
import json
import os
import time
from typing import TYPE_CHECKING
from urllib.parse import unquote

import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from app.main import app
from app.models import MAX_TIME_LIMIT_SECONDS
from app.routers import generate, solve
from app.routers.service import MAX_REQUEST_BYTES

from .checker import assert_feasible
from .conftest import line_locations

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path
    from typing import Any

client = TestClient(app, raise_server_exceptions=False)
ORIGIN = "http://localhost:3000"


def payload(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {"locations": line_locations([0, 10]), "vehicles": [{"id": 1}]}
    body.update(overrides)
    return body


def test_generate_returns_python_script() -> None:
    response = client.post("/model/generate", json=payload(name="my run"))

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/x-python")
    assert response.headers["content-disposition"] == 'attachment; filename="my_run.py"'
    assert len(response.headers["x-operation-id"]) == 24
    compile(response.text, "my_run.py", "exec")


def test_invalid_config_returns_422_with_operation_id() -> None:
    response = client.post("/model/generate", json=payload(depot_id=5))

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["id"] == response.headers["x-operation-id"]
    assert "`depot_id` 5 is not the `id` of any location." in detail["errors"][0]["msg"]
    # the request body is not echoed back
    assert all("input" not in error for error in detail["errors"])


def test_validate_reports_errors_without_solving() -> None:
    assert client.post("/model/validate", json=payload()).status_code == 204

    response = client.post("/model/validate", json=payload(depot_id=5))
    assert response.status_code == 422
    assert response.json()["detail"]["errors"][0]["loc"] == ["body", "depot_id"]


def test_malformed_json_returns_422() -> None:
    response = client.post(
        "/model/generate", content=b"{", headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 422
    assert response.json()["detail"]["id"]


def test_oversized_request_is_rejected() -> None:
    response = client.post(
        "/model/generate",
        content=b" " * (MAX_REQUEST_BYTES + 1),
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 413
    assert response.json()["detail"]["id"] == response.headers["x-operation-id"]


def test_oversized_chunked_request_is_rejected() -> None:
    def chunks() -> Iterator[bytes]:
        # A generator body is sent chunked, without a Content-Length header.
        for _ in range(11):
            yield b" " * (MAX_REQUEST_BYTES // 10)

    response = client.post(
        "/model/generate", content=chunks(), headers={"Content-Type": "application/json"}
    )
    assert response.status_code == 413
    assert response.json()["detail"]["id"] == response.headers["x-operation-id"]


def test_nul_in_description_returns_422() -> None:
    response = client.post("/model/generate", json=payload(description="a\u0000b"))
    assert response.status_code == 422


def test_description_may_contain_template_placeholders() -> None:
    description = "__BLOCKS__ __HEADER__ __ENTRY_FILENAME__"
    response = client.post("/model/generate", json=payload(description=description))
    assert response.status_code == 200
    assert f"# {description}\n" in response.text


def test_unexpected_error_returns_500_with_operation_id(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def boom(*_args: object, **_kwargs: object) -> str:
        raise RuntimeError("boom")

    monkeypatch.setattr(generate, "build_script", boom)
    response = client.post("/model/generate", json=payload())

    assert response.status_code == 500
    assert response.json() == {
        "detail": {"id": response.headers["x-operation-id"], "error": "Internal server error."}
    }


def test_cors_exposes_operation_id_and_filename_headers() -> None:
    response = client.post("/model/generate", json=payload(), headers={"Origin": ORIGIN})

    assert response.headers["access-control-allow-origin"] == ORIGIN
    exposed = response.headers["access-control-expose-headers"].lower()
    assert "x-operation-id" in exposed
    assert "content-disposition" in exposed


def test_cors_rejects_unknown_origin() -> None:
    response = client.post(
        "/model/generate", json=payload(), headers={"Origin": "https://evil.example"}
    )
    assert "access-control-allow-origin" not in response.headers


def test_root_reports_the_service_is_up() -> None:
    with TestClient(app) as running:  # also sends lifespan events through the middleware
        response = running.get("/")

    assert response.json() == {"status": "working"}


@pytest.mark.parametrize(
    ("name", "filename"),
    [("route.py", "route.py"), (".py", "generated_vrp.py"), ("a" * 120, f"{'a' * 97}.py")],
)
def test_download_name_keeps_one_py_extension(name: str, filename: str) -> None:
    response = client.post("/model/generate", json=payload(name=name))

    assert response.headers["content-disposition"] == f'attachment; filename="{filename}"'


def test_download_name_keeps_letters_of_any_language() -> None:
    response = client.post("/model/generate", json=payload(name="Пекарня №1"))
    header = response.headers["content-disposition"]
    assert header.startswith('attachment; filename="')
    assert unquote(header.split("filename*=UTF-8''")[1]) == "Пекарня__1.py"
    assert "# Run: python Пекарня__1.py <config.json>" in response.text


def test_long_download_names_fit_any_file_system() -> None:
    response = client.post("/model/generate", json=payload(name="ベーカリー" * 40))
    name = unquote(response.headers["content-disposition"].split("filename*=UTF-8''")[1])
    assert len(name.encode()) <= 255
    assert set(name) <= set("ベーカリー.py")


def test_solve_returns_the_script_error() -> None:
    cfg = payload()
    cfg["locations"][1]["skills"] = ["crane"]
    response = client.post("/model/solve", json=cfg)
    assert response.status_code == 200
    assert response.json()["status"] == "error"
    assert "No vehicle may serve" in response.json()["message"]


def test_openapi_documents_the_request_body() -> None:
    spec = client.get("/openapi.json").json()
    body = spec["paths"]["/model/generate"]["post"]["requestBody"]

    assert body["content"]["application/json"]["schema"]["$ref"].endswith("/RoutingConfig")
    strategies = spec["components"]["schemas"]["FirstSolutionStrategy"]["enum"]
    assert "PATH_CHEAPEST_ARC" in strategies
    assert "EVALUATOR_STRATEGY" not in strategies


# --- /model/solve -----------------------------------------------------------


def test_solve_returns_the_routes() -> None:
    cfg = payload(locations=line_locations([0, 10, 20]), vehicles=[{"id": 7}])
    response = client.post("/model/solve", json=cfg)

    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "success"
    assert result["total_distance"] == 40
    assert result["dropped_location_ids"] == []
    [route] = result["routes"]
    assert route["vehicle_id"] == 7
    assert route["used"] is True
    assert route["location_ids"] in ([0, 1, 2, 0], [0, 2, 1, 0])
    assert route["distance"] == 40
    assert_feasible(cfg, result)


def test_solve_returns_the_breaks() -> None:
    item = {"duration": 10, "time_window": [5, 9]}
    cfg = payload(vehicles=[{"id": 1, "breaks": [item]}, {"id": 2}])
    routes = client.post("/model/solve", json=cfg).json()["routes"]

    assert [route["breaks"] for route in routes if not route["used"]] == [[]]
    cfg["vehicles"].pop()
    [route] = client.post("/model/solve", json=cfg).json()["routes"]
    assert route["breaks"] == [{"start": 5, "duration": 10}]


def test_solve_returns_the_overtime() -> None:
    cfg = payload(vehicles=[{"id": 1, "overtime": {"after": 10, "cost": 2}}])
    [route] = client.post("/model/solve", json=cfg).json()["routes"]
    assert route["overtime"] == 10

    [route] = client.post("/model/solve", json=payload(vehicles=[{"id": 1}])).json()["routes"]
    assert route["overtime"] is None


def test_solve_warns_about_settings_without_effect() -> None:
    cfg = payload(vehicles=[{"id": 1, "capacity": 5}])
    warnings = client.post("/model/solve", json=cfg).json()["warnings"]

    assert warnings == [
        "Vehicle capacities have no effect unless `constraints.capacity` is `true`."
    ]
    assert client.post("/model/solve", json=payload()).json()["warnings"] == []


def test_solve_reports_no_solution() -> None:
    response = client.post(
        "/model/solve",
        json=payload(
            locations=line_locations([0, 10, 20], demand=5),
            vehicles=[{"id": 1, "capacity": 1}],
            constraints={"capacity": True},
        ),
    )

    assert response.status_code == 200
    result = response.json()
    assert result["status"] == "no_solution"
    assert isinstance(result["solver_status"], int)


def test_solve_rejects_an_invalid_config(monkeypatch: pytest.MonkeyPatch) -> None:
    def never(*_args: object) -> dict[str, Any]:
        raise AssertionError("an invalid config must not reach the solver")

    monkeypatch.setattr(solve, "run_solver_script", never)
    response = client.post("/model/solve", json=payload(depot_id=5))

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["id"] == response.headers["x-operation-id"]
    assert "`depot_id` 5 is not the `id` of any location." in detail["errors"][0]["msg"]


def test_solve_times_out_and_kills_the_solver(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    pid_file = tmp_path / "pid"
    hang = (
        f"import os, time\nopen({str(pid_file)!r}, 'w').write(str(os.getpid()))\ntime.sleep(60)\n"
    )
    monkeypatch.setattr(solve, "build_script", lambda _cfg: hang)
    monkeypatch.setattr(
        solve, "settings", solve.SolveSettings(max_time_limit_seconds=1, timeout_grace_seconds=1)
    )

    started = time.perf_counter()
    response = client.post("/model/solve", json=payload())

    assert time.perf_counter() - started < 10
    assert response.status_code == 504
    assert response.json() == {
        "detail": {
            "id": response.headers["x-operation-id"],
            "error": "The solver did not finish within 2 s and was stopped.",
        }
    }
    with pytest.raises(ProcessLookupError):
        os.kill(int(pid_file.read_text()), 0)
    assert not solve._slots.locked()


@pytest.mark.parametrize(
    ("sign_of_life", "status"), [(20, solve.CLIENT_CLOSED_REQUEST), (0.05, 200)]
)
def test_solve_stops_when_the_client_disconnects(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, sign_of_life: float, status: int
) -> None:
    monkeypatch.setattr(solve, "SIGN_OF_LIFE_SECONDS", sign_of_life)
    pid_file = tmp_path / "pid"
    hang = (
        f"import os, time\nopen({str(pid_file)!r}, 'w').write(str(os.getpid()))\ntime.sleep(60)\n"
    )
    monkeypatch.setattr(solve, "build_script", lambda _cfg: hang)
    body = json.dumps(payload()).encode()
    requests = iter([{"type": "http.request", "body": body, "more_body": False}])
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        if message := next(requests, None):
            return message
        while not (pid_file.exists() and pid_file.read_text() and (sent or status != 200)):
            await asyncio.sleep(0.02)
        return {"type": "http.disconnect"}

    async def send(message: dict[str, Any]) -> None:
        await asyncio.sleep(0)
        sent.append(message)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/model/solve",
        "raw_path": b"/model/solve",
        "root_path": "",
        "query_string": b"",
        "headers": [(b"content-type", b"application/json")],
        "client": ("testclient", 50000),
        "server": ("testserver", 80),
    }
    started = time.perf_counter()
    asyncio.run(app(scope, receive, send))

    assert time.perf_counter() - started < 5
    assert sent[0]["status"] == status
    with pytest.raises(ProcessLookupError):
        os.kill(int(pid_file.read_text()), 0)
    assert not solve._slots.locked()


@pytest.mark.parametrize("sign_of_life", [20, 0.05])
def test_long_solve_sends_signs_of_life_before_the_same_result(
    monkeypatch: pytest.MonkeyPatch, sign_of_life: float
) -> None:
    async def slow_run(*_args: object) -> dict[str, Any]:
        await asyncio.sleep(0.3)
        return {"status": "no_solution", "solver_status": 4}

    monkeypatch.setattr(solve, "run_solver_script", slow_run)
    monkeypatch.setattr(solve, "SIGN_OF_LIFE_SECONDS", sign_of_life)
    response = client.post("/model/solve", json=payload())

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/json"
    assert response.headers["x-operation-id"]
    assert response.text.startswith("  ") == (sign_of_life < 1)
    assert response.json() == {
        "status": "no_solution",
        "solver_status": 4,
        "reason": None,
        "warnings": [],
    }


def test_long_solve_reports_a_late_failure_in_the_body(monkeypatch: pytest.MonkeyPatch) -> None:
    failures: list[Exception] = [
        solve.SolverTimeoutError(),
        solve.RequestValidationError([{"type": "value_error", "loc": ("body",), "msg": "No."}]),
    ]

    async def failing_run(*_args: object) -> dict[str, Any]:
        await asyncio.sleep(0.2)
        raise failures.pop(0)

    monkeypatch.setattr(solve, "run_solver_script", failing_run)
    monkeypatch.setattr(solve, "SIGN_OF_LIFE_SECONDS", 0.05)
    late = client.post("/model/solve", json=payload())
    assert late.status_code == 200
    assert late.json()["detail"]["id"] == late.headers["x-operation-id"]
    assert "did not finish within" in late.json()["detail"]["error"]
    invalid = client.post("/model/solve", json=payload())
    assert invalid.json()["detail"]["errors"][0]["msg"] == "No."
    assert not solve._slots.locked()


def test_disconnect_watcher_skips_other_messages() -> None:
    messages = iter([{"type": "http.request", "body": b""}, {"type": "http.disconnect"}])

    async def receive() -> dict[str, Any]:
        await asyncio.sleep(0)
        return next(messages)

    asyncio.run(solve._client_left(Request({"type": "http"}, receive)))

    assert next(messages, None) is None


def test_solve_crash_returns_500_with_operation_id(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(solve, "build_script", lambda _cfg: "raise SystemExit(3)\n")
    response = client.post("/model/solve", json=payload())

    assert response.status_code == 500
    assert response.json() == {
        "detail": {"id": response.headers["x-operation-id"], "error": "The solver process failed."}
    }


@pytest.mark.parametrize(
    ("printed", "error"),
    [
        ('{"status": "maybe"}', "The solver returned an unexpected result."),
        ("not json", "The solver process failed."),
        ("[1, 2]", "The solver returned an unexpected result."),
    ],
)
def test_solve_rejects_unexpected_solver_output(
    monkeypatch: pytest.MonkeyPatch, printed: str, error: str
) -> None:
    monkeypatch.setattr(solve, "build_script", lambda _cfg: f"print({printed!r})\n")
    response = client.post("/model/solve", json=payload())

    assert response.status_code == 500
    assert response.json() == {"detail": {"id": response.headers["x-operation-id"], "error": error}}


@pytest.mark.parametrize("value", ["0", "-1", "two"])
def test_solve_settings_reject_invalid_environment_values(
    monkeypatch: pytest.MonkeyPatch, value: str
) -> None:
    monkeypatch.setenv("SOLVE_MAX_CONCURRENCY", value)
    with pytest.raises(ValueError, match="SOLVE_MAX_CONCURRENCY must be a positive integer"):
        solve.SolveSettings.from_env()


def test_solve_is_turned_away_when_every_slot_is_busy(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(solve, "_slots", asyncio.Semaphore(0))
    response = client.post("/model/solve", json=payload())

    assert response.status_code == 503
    assert response.headers["retry-after"] == "5"
    assert response.json()["detail"]["id"] == response.headers["x-operation-id"]


def test_solve_rejects_more_locations_than_its_cap(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[int] = []

    async def fake_run(_script: str, config: dict[str, Any], _timeout: float) -> dict[str, Any]:
        calls.append(len(config["locations"]))
        await asyncio.sleep(0)
        return {"status": "no_solution", "solver_status": 4}

    monkeypatch.setattr(solve, "run_solver_script", fake_run)
    monkeypatch.setattr(solve, "settings", solve.SolveSettings(max_locations=3))

    at_cap = client.post("/model/solve", json=payload(locations=line_locations([0, 10, 20])))
    assert at_cap.status_code == 200

    over = client.post("/model/solve", json=payload(locations=line_locations([0, 10, 20, 30])))
    assert over.status_code == 422
    detail = over.json()["detail"]
    assert detail["id"] == over.headers["x-operation-id"]
    [error] = detail["errors"]
    assert error["loc"] == ["body", "locations"]
    assert "limited to 3 locations, got 4" in error["msg"]
    assert calls == [3]


def test_solve_location_cap_comes_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SOLVE_MAX_LOCATIONS", "500")
    assert solve.SolveSettings.from_env().max_locations == 500
    monkeypatch.delenv("SOLVE_MAX_LOCATIONS")
    assert solve.SolveSettings.from_env().max_locations == 2_000


def test_solve_searches_as_long_as_a_downloaded_script() -> None:
    assert solve.SolveSettings().max_time_limit_seconds == MAX_TIME_LIMIT_SECONDS


@pytest.mark.parametrize(("requested", "applied"), [(5, 5), (600, 60), (0, 60)])
def test_solve_caps_the_time_limit(
    monkeypatch: pytest.MonkeyPatch, requested: int, applied: int
) -> None:
    calls: list[tuple[dict[str, Any], float]] = []

    async def fake_run(_script: str, config: dict[str, Any], timeout: float) -> dict[str, Any]:
        calls.append((config, timeout))
        await asyncio.sleep(0)
        return {"status": "no_solution", "solver_status": 4}

    monkeypatch.setattr(solve, "run_solver_script", fake_run)
    monkeypatch.setattr(solve, "settings", solve.SolveSettings(max_time_limit_seconds=60))
    response = client.post(
        "/model/solve", json=payload(solver_options={"time_limit_seconds": requested})
    )

    assert response.status_code == 200
    [(config, timeout)] = calls
    assert config["solver_options"]["time_limit_seconds"] == applied
    assert timeout == applied + solve.SolveSettings.timeout_grace_seconds


def test_openapi_documents_the_solve_result() -> None:
    spec = client.get("/openapi.json").json()
    ok = spec["paths"]["/model/solve"]["post"]["responses"]["200"]
    schema = ok["content"]["application/json"]["schema"]

    assert {ref["$ref"].rsplit("/", 1)[1] for ref in schema["oneOf"]} == {
        "SolveSuccess",
        "SolveNoSolution",
        "SolveError",
    }
    assert schema["discriminator"]["propertyName"] == "status"
