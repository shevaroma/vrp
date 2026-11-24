import logging

from fastapi import APIRouter, HTTPException, Request, Response, status

from app.generator.builder import build_script
from app.models import RoutingConfig

from .service import MAX_CODE_BYTES, safe_filename

logger = logging.getLogger("vrp")
router = APIRouter()


@router.post(
    "/generate",
    tags=["generator"],
    response_class=Response,
    responses={
        200: {
            "content": {"text/x-python": {}},
            "description": "Generated OR-Tools solver script (downloaded as an attachment).",
        },
        422: {"description": "Invalid configuration: `{detail: {id, errors}}`."},
    },
)
async def generate_template(cfg: RoutingConfig, request: Request) -> Response:
    op_id = request.state.op_id
    filename = safe_filename(cfg.name)

    try:
        code = build_script(cfg, filename=filename)
    except SyntaxError as exc:
        logger.exception("op=%s generated script does not compile", op_id)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"id": op_id, "error": f"Generated script is invalid: {exc}"},
        ) from exc

    code_bytes = code.encode("utf-8")
    if len(code_bytes) > MAX_CODE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "id": op_id,
                "error": f"Generated code too large: {len(code_bytes) / 1024:.1f} KiB",
            },
        )

    logger.info(
        "op=%s generated %s (%d locations, %d vehicles)",
        op_id,
        filename,
        len(cfg.locations),
        len(cfg.vehicles),
    )
    return Response(
        content=code_bytes,
        media_type="text/x-python",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-cache",
        },
    )
