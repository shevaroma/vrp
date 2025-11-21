import ast
import logging

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from pydantic import ValidationError

from app.generator.builder import build_script
from app.models import RoutingConfig

from .service import MAX_CODE_BYTES, new_id, safe_filename


router = APIRouter()
logger = logging.getLogger(__name__)


@router.post(
    "/generate",
    tags=["generator"],
    summary="Generate and download Python script",
)
async def generate_template(request: Request):
    op_id = new_id()
    logger.info("Generate request received", extra={"id": op_id})

    try:
        raw_body = await request.body()
        cfg = RoutingConfig.model_validate_json(raw_body)
    except ValidationError as exc:
        logger.warning("Invalid configuration", extra={"id": op_id, "errors": exc.errors()})
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"id": op_id, "errors": exc.errors()},
        )

    filename = safe_filename(getattr(cfg, "name", None))

    try:
        code = build_script(cfg, filename=filename)

        if not code or not code.strip():
            raise ValueError("Generated code is empty")

        code_bytes = code.encode("utf-8")
        if len(code_bytes) > MAX_CODE_BYTES:
            raise ValueError(f"Generated code too large: {len(code_bytes)/1024:.1f} KiB")

        ast.parse(code)

        def stream():
            yield code_bytes

        headers = {
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Operation-ID": op_id,
            "Cache-Control": "no-cache",
        }

        logger.info(
            "Script generated → download started",
            extra={"id": op_id, "filename": filename, "size_kb": round(len(code_bytes) / 1024, 2)},
        )

        return StreamingResponse(
            stream(),
            media_type="text/x-python",
            headers=headers,
        )

    except (ValueError, SyntaxError) as exc:
        logger.error("Generation failed", exc_info=True, extra={"id": op_id, "error": str(exc)})
        raise HTTPException(status_code=500, detail={"id": op_id, "error": str(exc)})
    except Exception as exc:
        logger.exception("Unexpected error", extra={"id": op_id})
        raise HTTPException(
            status_code=500, detail={"id": op_id, "error": "Internal server error"}
        )
