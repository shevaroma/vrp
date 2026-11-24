import re
import secrets
from typing import Final

MAX_CODE_BYTES: Final[int] = 200_000
MAX_REQUEST_BYTES: Final[int] = 10 * 1024 * 1024
OPERATION_ID_HEADER: Final[str] = "X-Operation-ID"

_filename_re = re.compile(r"[^A-Za-z0-9_.-]")
# `input` echoes the offending (possibly whole) request body; `url` links to pydantic docs.
_DROPPED_ERROR_KEYS: Final[frozenset[str]] = frozenset({"input", "url"})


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
        err = {k: v for k, v in err.items() if k not in _DROPPED_ERROR_KEYS}
        ctx = err.get("ctx")
        if ctx:
            ctx = ctx.copy()
            for key, val in ctx.items():
                if not isinstance(val, (str, int, float, bool, type(None))):
                    ctx[key] = str(val)
            err["ctx"] = ctx
        cleaned.append(err)
    return cleaned
