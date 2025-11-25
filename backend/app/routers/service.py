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


def sanitize_errors(errors: list[dict]) -> list[dict]:
    cleaned = []
    for err in errors:
        err = err.copy()
        ctx = err.get("ctx")
        if ctx:
            ctx = ctx.copy()
            for key, val in ctx.items():
                if not isinstance(val, (str, int, float, bool, type(None))):
                    ctx[key] = str(val)
            err["ctx"] = ctx
        cleaned.append(err)
    return cleaned
