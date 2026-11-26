from __future__ import annotations

from typing import TYPE_CHECKING

from fastapi.testclient import TestClient

from app.main import app
from app.routers import generate
from app.routers.service import MAX_REQUEST_BYTES

from .conftest import line_locations

if TYPE_CHECKING:
    from collections.abc import Iterator
    from typing import Any

    import pytest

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


def test_long_name_keeps_py_extension() -> None:
    response = client.post("/model/generate", json=payload(name="a" * 120))

    assert response.status_code == 200
    disposition = response.headers["content-disposition"]
    assert disposition == f'attachment; filename="{"a" * 97}.py"'


def test_invalid_config_returns_422_with_operation_id() -> None:
    response = client.post("/model/generate", json=payload(depot_index=5))

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["id"] == response.headers["x-operation-id"]
    assert "depot_index 5 out of range" in detail["errors"][0]["msg"]
    # the request body is not echoed back
    assert all("input" not in error for error in detail["errors"])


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


def test_unexpected_error_returns_500_with_operation_id(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def boom(*_args: object, **_kwargs: object) -> str:
        raise RuntimeError("boom")

    monkeypatch.setattr(generate, "build_script", boom)
    response = client.post("/model/generate", json=payload())

    assert response.status_code == 500
    assert response.json() == {
        "detail": {"id": response.headers["x-operation-id"], "error": "Internal server error"}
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


def test_openapi_documents_the_request_body() -> None:
    spec = client.get("/openapi.json").json()
    body = spec["paths"]["/model/generate"]["post"]["requestBody"]

    assert body["content"]["application/json"]["schema"]["$ref"].endswith("/RoutingConfig")
    strategies = spec["components"]["schemas"]["FirstSolutionStrategy"]["enum"]
    assert "PATH_CHEAPEST_ARC" in strategies
    assert "EVALUATOR_STRATEGY" not in strategies
