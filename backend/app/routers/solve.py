import asyncio
import logging
import os
import time
from dataclasses import dataclass
from typing import Any, Self

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from pydantic import TypeAdapter, ValidationError

from app.generator.builder import build_script
from app.models import ErrorResponse, RoutingConfig, SolveResult
from app.solver_process import SolverProcessError, SolverTimeoutError, run_solver_script

logger = logging.getLogger("vrp")
router = APIRouter()

RETRY_AFTER_SECONDS = 5
CLIENT_CLOSED_REQUEST = (
    499  # nginx's code for a client that left; only the log shows it
)


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    if not raw.isdigit() or int(raw) < 1:
        raise ValueError(f"{name} must be a positive integer, got {raw!r}")
    return int(raw)


@dataclass(frozen=True)
class SolveSettings:
    max_time_limit_seconds: int = 60
    timeout_grace_seconds: int = 10
    max_concurrency: int = 2
    max_locations: int = 2_000

    @classmethod
    def from_env(cls) -> Self:
        return cls(
            max_time_limit_seconds=_env_int(
                "SOLVE_MAX_TIME_LIMIT_SECONDS", cls.max_time_limit_seconds
            ),
            timeout_grace_seconds=_env_int(
                "SOLVE_TIMEOUT_GRACE_SECONDS", cls.timeout_grace_seconds
            ),
            max_concurrency=_env_int("SOLVE_MAX_CONCURRENCY", cls.max_concurrency),
            max_locations=_env_int("SOLVE_MAX_LOCATIONS", cls.max_locations),
        )

    def time_limit(self, requested: int) -> int:
        """The config's time limit, capped; 0 (no limit) gets the cap as well."""
        if requested <= 0:
            return self.max_time_limit_seconds
        return min(requested, self.max_time_limit_seconds)


settings = SolveSettings.from_env()
# Per API process; a solve over the limit is turned away instead of queued.
_slots = asyncio.Semaphore(settings.max_concurrency)
_result_adapter: TypeAdapter[SolveResult] = TypeAdapter(SolveResult)


def _error(
    status_code: int, op_id: str, message: str, headers: dict[str, str] | None = None
) -> HTTPException:
    return HTTPException(
        status_code, detail={"id": op_id, "error": message}, headers=headers
    )


async def _client_left(request: Request) -> None:
    """Return once the client disconnects; its request body has already been read."""
    while (await request.receive())["type"] != "http.disconnect":
        pass


async def _run_while_connected(
    request: Request, script: str, config: dict[str, Any], timeout: float
) -> dict[str, Any] | None:
    """The solver's result, or None if the client left first, which stops the solver."""
    solver = asyncio.create_task(run_solver_script(script, config, timeout))
    watcher = asyncio.create_task(_client_left(request))
    try:
        await asyncio.wait({solver, watcher}, return_when=asyncio.FIRST_COMPLETED)
        if solver.done():
            return solver.result()
        watcher.result()  # raises if the watcher failed instead of seeing the client leave
        return None
    finally:
        solver.cancel()
        watcher.cancel()
        await asyncio.wait({solver, watcher})


@router.post(
    "/solve",
    responses={
        422: {
            "description": (
                "Invalid configuration, or more locations than the solve endpoint "
                "accepts: `{detail: {id, errors}}`."
            )
        },
        500: {
            "model": ErrorResponse,
            "description": "The solver process crashed or printed an unexpected result.",
        },
        503: {
            "model": ErrorResponse,
            "description": "Every solver slot is busy; retry after `Retry-After` seconds.",
        },
        504: {
            "model": ErrorResponse,
            "description": "The solver ran past its wall-clock timeout and was stopped.",
        },
    },
)
async def solve(cfg: RoutingConfig, request: Request) -> SolveResult:
    """Run the generated solver in a child process, with a capped time limit and location count."""
    op_id: str = request.state.op_id
    if len(cfg.locations) > settings.max_locations:
        raise RequestValidationError(
            [
                {
                    "type": "too_long",
                    "loc": ("body", "locations"),
                    "msg": (
                        f"Solving in the app is limited to {settings.max_locations} locations "
                        f"(got {len(cfg.locations)}); download the script to solve this locally."
                    ),
                }
            ]
        )
    if _slots.locked():
        raise _error(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            op_id,
            "All solver slots are busy; try again in a few seconds.",
            {"Retry-After": str(RETRY_AFTER_SECONDS)},
        )

    time_limit = settings.time_limit(cfg.solver_options.time_limit_seconds)
    timeout = time_limit + settings.timeout_grace_seconds
    script = build_script(cfg)
    config = cfg.model_dump(mode="json")
    config["solver_options"]["time_limit_seconds"] = time_limit

    started = time.perf_counter()
    async with _slots:
        try:
            raw = await _run_while_connected(request, script, config, timeout)
        except SolverTimeoutError:
            logger.warning("op=%s solver killed after %d s", op_id, timeout)
            raise _error(
                status.HTTP_504_GATEWAY_TIMEOUT,
                op_id,
                f"The solver did not finish within {timeout} s and was stopped.",
            ) from None
        except SolverProcessError as exc:
            logger.error("op=%s %s; stderr:\n%s", op_id, exc, exc.stderr)
            raise _error(
                status.HTTP_500_INTERNAL_SERVER_ERROR,
                op_id,
                "The solver process failed.",
            ) from None
    if raw is None:
        raise _error(CLIENT_CLOSED_REQUEST, op_id, "The client closed the request.")

    try:
        result = _result_adapter.validate_python(raw)
    except ValidationError as exc:
        logger.error("op=%s solver printed an unexpected result: %s", op_id, exc)
        raise _error(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            op_id,
            "The solver returned an unexpected result.",
        ) from None

    logger.info(
        "op=%s solve %s in %.1fs (time limit %d s, %d locations, %d vehicles)",
        op_id,
        result.status,
        time.perf_counter() - started,
        time_limit,
        len(cfg.locations),
        len(cfg.vehicles),
    )
    return result
