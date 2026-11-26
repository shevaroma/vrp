import logging
import os
import time
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.routers import generate, solve
from app.routers.service import MAX_REQUEST_BYTES, OPERATION_ID_HEADER, new_id, sanitize_errors

logger = logging.getLogger("vrp")
logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)

DEFAULT_CORS_ORIGINS = "http://localhost:3000,http://127.0.0.1:3000"


def cors_origins() -> list[str]:
    raw = os.environ.get("CORS_ALLOW_ORIGINS", DEFAULT_CORS_ORIGINS)
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def too_large_response(op_id: str) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
        content={"detail": {"id": op_id, "error": "Request body too large"}},
    )


class RequestTooLarge(HTTPException):
    def __init__(self) -> None:
        super().__init__(status_code=status.HTTP_413_CONTENT_TOO_LARGE)


class BodySizeLimit:
    """Stop reading a request body past MAX_REQUEST_BYTES.

    Covers bodies without a Content-Length (chunked uploads), which the check in
    `operation_context` can't see. FastAPI re-raises HTTPExceptions from body parsing,
    so the handler below answers with the usual 413.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > MAX_REQUEST_BYTES:
                    raise RequestTooLarge
            return message

        await self.app(scope, limited_receive, send)


app = FastAPI(title="VRP Model Configurator")
# Added first so it sits inside `operation_context` and the CORS middleware.
app.add_middleware(BodySizeLimit)


@app.middleware("http")
async def operation_context(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """Tag each request with an operation id, log it, and turn crashes into a traced 500."""
    op_id = new_id()
    request.state.op_id = op_id
    started = time.perf_counter()

    content_length = request.headers.get("content-length")
    if content_length and content_length.isdigit() and int(content_length) > MAX_REQUEST_BYTES:
        response: Response = too_large_response(op_id)
    else:
        try:
            response = await call_next(request)
        except Exception:
            logger.exception(
                "op=%s unhandled error on %s %s", op_id, request.method, request.url.path
            )
            response = JSONResponse(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                content={"detail": {"id": op_id, "error": "Internal server error"}},
            )

    response.headers[OPERATION_ID_HEADER] = op_id
    logger.info(
        "op=%s %s %s -> %s in %.0fms",
        op_id,
        request.method,
        request.url.path,
        response.status_code,
        (time.perf_counter() - started) * 1000,
    )
    return response


@app.exception_handler(RequestValidationError)
def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    op_id = getattr(request.state, "op_id", new_id())
    errors = sanitize_errors([dict(e) for e in exc.errors()])
    logger.info("op=%s validation failed: %s", op_id, [e.get("msg") for e in errors])
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={"detail": {"id": op_id, "errors": errors}},
    )


@app.exception_handler(RequestTooLarge)
def too_large_handler(request: Request, _exc: RequestTooLarge) -> JSONResponse:
    return too_large_response(getattr(request.state, "op_id", new_id()))


# Added last so it wraps everything, including error responses.
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
    expose_headers=[OPERATION_ID_HEADER, "Content-Disposition"],
)
app.include_router(generate.router, prefix="/model", tags=["generator"])
app.include_router(solve.router, prefix="/model", tags=["solver"])


@app.get("/", tags=["health"])
async def root() -> dict:
    return {"status": "working"}
