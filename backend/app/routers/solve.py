import asyncio
import json
import logging
import os
import time
from collections.abc import AsyncIterator, Coroutine
from dataclasses import dataclass
from typing import Any, Self

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import StreamingResponse
from pydantic import TypeAdapter, ValidationError

from app import roads
from app.generator.builder import build_script
from app.generator.road_tables import RoadServerError
from app.models import (
    MAX_TIME_LIMIT_SECONDS,
    DistanceMetric,
    ErrorResponse,
    RoutingConfig,
    SolveResult,
    SolveSuccess,
    sentence,
)
from app.routers.service import validation_detail
from app.solver_process import SolverProcessError, SolverTimeoutError, run_solver_script

logger = logging.getLogger("vrp")
router = APIRouter()

RETRY_AFTER_SECONDS = 5
SIGN_OF_LIFE_SECONDS = 20  # Safari gives up after a minute without one
CLIENT_CLOSED_REQUEST = 499  # nginx's code for a client that left; only the log shows it


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    if not raw.isdigit() or int(raw) < 1:
        raise ValueError(f"{name} must be a positive integer, got {raw!r}")
    return int(raw)


@dataclass(frozen=True)
class SolveSettings:
    max_time_limit_seconds: int = MAX_TIME_LIMIT_SECONDS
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


settings = SolveSettings.from_env()
# Per API process; a solve over the limit is turned away instead of queued.
_slots = asyncio.Semaphore(settings.max_concurrency)
_result_adapter: TypeAdapter[SolveResult] = TypeAdapter(SolveResult)


def _error(
    status_code: int, op_id: str, message: str, headers: dict[str, str] | None = None
) -> HTTPException:
    return HTTPException(status_code, detail={"id": op_id, "error": message}, headers=headers)


async def _client_left(request: Request) -> None:
    """Return once the client disconnects; its request body has already been read."""
    while (await request.receive())["type"] != "http.disconnect":
        pass


async def _run_while_connected(
    request: Request, work: Coroutine[Any, Any, dict[str, Any]]
) -> dict[str, Any] | None:
    """The solver's result, or None if the client left first, which stops the solver."""
    solver = asyncio.create_task(work)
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


async def _road_tables(config: dict[str, Any], op_id: str) -> dict[str, Any]:
    try:
        return await asyncio.to_thread(roads.tables, config)
    except RoadServerError as exc:
        logger.warning("op=%s %s", op_id, exc)
        raise _error(status.HTTP_502_BAD_GATEWAY, op_id, str(exc)) from None
    except ValueError as exc:
        raise RequestValidationError([
            {"type": "value_error", "loc": ("body", "locations"), "msg": sentence(str(exc))}
        ]) from None


async def _with_signs_of_life(work: asyncio.Task[SolveResult], op_id: str) -> AsyncIterator[bytes]:
    """A space now and then until the result, which stays valid JSON."""
    try:
        while not (await asyncio.wait({work}, timeout=SIGN_OF_LIFE_SECONDS))[0]:
            yield b" "
        try:
            yield _result_adapter.dump_json(work.result())
        except HTTPException as exc:
            yield json.dumps({"detail": exc.detail}).encode()
        except RequestValidationError as exc:
            yield json.dumps({"detail": validation_detail(op_id, exc)}).encode()
    finally:
        work.cancel()
        await asyncio.wait({work})


@router.post(
    "/solve",
    response_model=SolveResult,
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
        502: {
            "model": ErrorResponse,
            "description": "The road server didn't answer; only with real roads.",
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
async def solve(cfg: RoutingConfig, request: Request) -> Any:
    """Run the generated solver in a child process, with a capped time limit and location count.

    After 20 seconds, the response starts with status 200 and spaces until the result is there.
    If the solve fails after that, the body has the `detail` of an error response.
    """
    op_id: str = request.state.op_id
    work = asyncio.create_task(_solve(cfg, request, op_id))
    try:
        done, _ = await asyncio.wait({work}, timeout=SIGN_OF_LIFE_SECONDS)
    except asyncio.CancelledError:
        work.cancel()
        raise
    if done:
        return work.result()
    return StreamingResponse(_with_signs_of_life(work, op_id), media_type="application/json")


async def _solve(cfg: RoutingConfig, request: Request, op_id: str) -> SolveResult:
    if len(cfg.locations) > settings.max_locations:
        raise RequestValidationError([
            {
                "type": "too_long",
                "loc": ("body", "locations"),
                "msg": (
                    f"Solving in the app is limited to {settings.max_locations} locations, "
                    f"got {len(cfg.locations)}. Download the script to solve this on your computer."
                ),
            }
        ])
    if _slots.locked():
        raise _error(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            op_id,
            "Too many searches are running at once. Stop one, or wait until it ends.",
            {"Retry-After": str(RETRY_AFTER_SECONDS)},
        )

    # 0 (no limit) gets the cap as well.
    cap = settings.max_time_limit_seconds
    time_limit = min(cfg.solver_options.time_limit_seconds or cap, cap)
    timeout = time_limit + settings.timeout_grace_seconds
    script = build_script(cfg)
    # Unset fields stay out, so the script can tell a forgotten setting from one turned off.
    config = cfg.model_dump(mode="json", exclude_unset=True)
    config.setdefault("solver_options", {})["time_limit_seconds"] = time_limit

    async def look_up_and_solve() -> dict[str, Any]:
        if cfg.distance_metric == DistanceMetric.ROADS:
            config["road_tables"] = await _road_tables(config, op_id)
        return await run_solver_script(script, config, timeout)

    started = time.perf_counter()
    async with _slots:
        try:
            raw = await _run_while_connected(request, look_up_and_solve())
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
                status.HTTP_500_INTERNAL_SERVER_ERROR, op_id, "The solver process failed."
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

    if cfg.distance_metric == DistanceMetric.ROADS and isinstance(result, SolveSuccess):
        try:
            await asyncio.to_thread(roads.add_lines, cfg, result)
        except RoadServerError as exc:
            logger.warning("op=%s no road lines: %s", op_id, exc)
            result.warnings.append(
                "The road server didn't send the lines for the map, so it shows straight ones. "
                "The distances and times are by road."
            )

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
