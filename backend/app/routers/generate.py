import logging

from fastapi import APIRouter, Request, Response

from app.generator.builder import build_script
from app.models import RoutingConfig

from .service import safe_filename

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
    filename = safe_filename(cfg.name)
    code = build_script(cfg, filename=filename)
    logger.info(
        "op=%s generated %s (%d locations, %d vehicles)",
        request.state.op_id,
        filename,
        len(cfg.locations),
        len(cfg.vehicles),
    )
    return Response(
        content=code,
        media_type="text/x-python",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-cache",
        },
    )
