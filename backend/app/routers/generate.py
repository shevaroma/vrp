import ast
import logging
import re
import uuid

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ValidationError

from app.generator.builder import build_script
from app.models import RoutingConfig

router = APIRouter()
logger = logging.getLogger(__name__)


class GenerateResponse(BaseModel):
    trace_id: str
    filename: str
    code: str


_filename_re = re.compile(r"[^A-Za-z0-9_.-]")


def _safe_filename(name: str) -> str:
    if not name:
        name = "generated_vrp"
    safe = _filename_re.sub("_", name)
    if not safe.lower().endswith(".py"):
        safe += ".py"
    return safe[:100]


MAX_CODE_BYTES = 200_000  # defensive cap (~200 KB)


@router.post("/generate", response_model=GenerateResponse, tags=["generator"])
async def generate_template(request: Request):
    trace_id = uuid.uuid4().hex
    body = await request.body()
    try:
        cfg = RoutingConfig.model_validate_json(body)
    except ValidationError as exc:
        logger.info(
            "RoutingConfig validation failed",
            extra={"trace_id": trace_id, "errors": exc.errors()},
        )
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"trace_id": trace_id, "errors": exc.errors()},
        )

    logger.info(
        "Template generation started",
        extra={"trace_id": trace_id, "config_name": cfg.name},
    )

    try:
        filename = _safe_filename(cfg.name)
        code = build_script(cfg, filename=filename)

        if not isinstance(code, str) or not code.strip():
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Generator produced empty code",
            )

        if len(code.encode("utf-8")) > MAX_CODE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Generated code too large",
            )

        try:
            ast.parse(code)
        except SyntaxError as se:
            logger.exception(
                "Generated code contains syntax error",
                extra={"trace_id": trace_id},
            )
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Generated code contains syntax error: {se}",
            ) from se

        logger.info(
            "Template generation succeeded",
            extra={"trace_id": trace_id, "filename": filename, "size": len(code)},
        )

        return JSONResponse(
            status_code=status.HTTP_200_OK,
            content={"trace_id": trace_id, "filename": filename, "code": code},
        )

    except HTTPException as exc:
        detail = exc.detail if isinstance(exc.detail, dict) else {"message": exc.detail}
        detail.setdefault("trace_id", trace_id)
        logger.warning(
            "Template generation failed",
            extra={"trace_id": trace_id, "status": exc.status_code},
        )
        raise HTTPException(status_code=exc.status_code, detail=detail) from exc
    except Exception as exc:
        logger.exception("Unexpected error generating template", extra={"trace_id": trace_id})
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"trace_id": trace_id, "message": str(exc)},
        ) from exc
