import re
import secrets
import unicodedata
from typing import Any, Final
from urllib.parse import quote

from fastapi.exceptions import RequestValidationError

# Two full tables for 2,000 locations take 40 to 70 MB.
MAX_REQUEST_BYTES: Final[int] = 100_000_000
OPERATION_ID_HEADER: Final[str] = "X-Operation-ID"

_filename_re = re.compile(r"[^\w.-]")
# `input` echoes the offending (possibly whole) request body; `url` links to pydantic docs.
_DROPPED_ERROR_KEYS: Final[frozenset[str]] = frozenset({"input", "url"})


def new_id() -> str:
    return secrets.token_hex(12)


def safe_filename(name: str) -> str:
    safe = _filename_re.sub("_", unicodedata.normalize("NFC", name.strip()) or "generated_vrp")
    if safe.lower().endswith(".py"):
        safe = safe[:-3] or "generated_vrp"
    # File systems count bytes, and most letters outside English take two or three.
    return f"{safe[:97].encode()[:240].decode(errors='ignore')}.py"


def attachment(filename: str) -> str:
    """A Content-Disposition header; letters outside English need an encoded name as well."""
    plain = re.sub(r"[^\x20-\x7e]", "_", filename)
    encoded = "" if filename.isascii() else f"; filename*=UTF-8''{quote(filename)}"
    return f'attachment; filename="{plain}"{encoded}'


def validation_detail(op_id: str, exc: RequestValidationError) -> dict[str, Any]:
    return {"id": op_id, "errors": sanitize_errors([dict(e) for e in exc.errors()])}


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
