from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

from .conftest import line_locations

client = TestClient(app)


def test_generate_returns_python_script() -> None:
    payload = {"name": "my run", "locations": line_locations([0, 10]), "vehicles": [{"id": 1}]}
    response = client.post("/model/generate", json=payload)

    assert response.status_code == 200
    assert response.headers["content-disposition"] == 'attachment; filename="my_run.py"'
    assert response.headers["x-operation-id"]
    compile(response.text, "my_run.py", "exec")


def test_invalid_config_returns_422_with_operation_id() -> None:
    payload = {
        "locations": line_locations([0, 10]),
        "vehicles": [{"id": 1}],
        "constraints": {"allow_split_deliveries": True},
    }
    response = client.post("/model/generate", json=payload)

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert detail["id"]
    assert "not supported" in detail["errors"][0]["msg"]
