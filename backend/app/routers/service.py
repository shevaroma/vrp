import re
import secrets
from typing import Final

MAX_CODE_BYTES: Final[int] = 200_000

_filename_re = re.compile(r"[^A-Za-z0-9_.-]")


def new_id() -> str:
    return secrets.token_hex(12)


def safe_filename(name: str | None) -> str:
    name = (name or "generated_vrp").strip() or "generated_vrp"
    safe = _filename_re.sub("_", name)
    if not safe.lower().endswith(".py"):
        safe += ".py"
    return safe[:100]
