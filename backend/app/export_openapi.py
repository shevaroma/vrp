"""Write the API's OpenAPI schema; the frontend generates its zod schemas from it.

Usage: python -m app.export_openapi [output path, default: openapi.json]
"""

import json
import sys
from pathlib import Path

from app.main import app

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "openapi.json"


def render() -> str:
    return json.dumps(app.openapi(), indent=2, ensure_ascii=False) + "\n"


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_PATH
    path.write_text(render(), encoding="utf-8")
    print(f"Wrote {path}")


if __name__ == "__main__":
    main()
