import ast

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from pydantic import ValidationError

from app.generator.builder import build_script
from app.models import RoutingConfig

from .service import MAX_CODE_BYTES, new_id, safe_filename, sanitize_errors

router = APIRouter()


@router.post("/generate", tags=["generator"])
async def generate_template(request: Request) -> StreamingResponse:
    op_id = new_id()

    try:
        cfg = RoutingConfig.model_validate_json(await request.body())
    except ValidationError as exc:
        clean_errors = sanitize_errors([dict(e) for e in exc.errors()])
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"id": op_id, "errors": clean_errors},
        ) from exc

    filename = safe_filename(cfg.name)

    try:
        code = build_script(cfg, filename=filename)
        if not code.strip():
            raise ValueError("Generated code is empty")

        code_bytes = code.encode("utf-8")
        if len(code_bytes) > MAX_CODE_BYTES:
            raise ValueError(
                f"Generated code too large: {len(code_bytes) / 1024:.1f} KiB"
            )

        ast.parse(code)

        headers = {
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Operation-ID": op_id,
            "Cache-Control": "no-cache",
        }

        return StreamingResponse(
            iter([code_bytes]),
            media_type="text/x-python",
            headers=headers,
        )

    except (ValueError, SyntaxError) as exc:
        raise HTTPException(
            status_code=500, detail={"id": op_id, "error": str(exc)}
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=500,
            detail={"id": op_id, "error": "Internal server error"},
        ) from exc
