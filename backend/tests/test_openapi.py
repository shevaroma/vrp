from __future__ import annotations

import sys
from typing import TYPE_CHECKING

from app.export_openapi import DEFAULT_PATH, main, render

if TYPE_CHECKING:
    from pathlib import Path

    import pytest


def test_committed_openapi_schema_is_current() -> None:
    """The frontend's zod schemas are generated from this file; regenerate both if it fails:

    cd backend && python -m app.export_openapi
    cd frontend && npm run generate:api
    """
    assert DEFAULT_PATH.read_text(encoding="utf-8") == render()


def test_export_writes_the_schema_to_a_path(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    target = tmp_path / "openapi.json"
    monkeypatch.setattr(sys, "argv", ["export_openapi", str(target)])
    main()

    assert target.read_text(encoding="utf-8") == render()
