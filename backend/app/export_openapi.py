"""Write the OpenAPI schema the frontend's zod schemas come from to openapi.json."""

import json
from pathlib import Path

from app.main import app

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "openapi.json"


def render() -> str:
    return json.dumps(app.openapi(), indent=2, ensure_ascii=False) + "\n"


if __name__ == "__main__":
    DEFAULT_PATH.write_text(render(), encoding="utf-8")
    print(f"Wrote {DEFAULT_PATH}")
