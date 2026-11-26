"""Run a generated solver script in a child process, the way a user runs a download."""

from __future__ import annotations

import asyncio
import contextlib
import json
import sys
import tempfile
from pathlib import Path
from typing import Any

STDERR_TAIL_CHARS = 4000


class SolverTimeoutError(Exception):
    """The script ran past its wall-clock timeout and was killed."""


class SolverProcessError(Exception):
    """The script exited abnormally or did not print a JSON object."""

    def __init__(self, message: str, stderr: str = "") -> None:
        super().__init__(message)
        self.stderr = stderr


async def run_solver_script(script: str, config: dict[str, Any], timeout: float) -> dict[str, Any]:
    """Run `python solver.py config.json` and return the JSON object it prints.

    The child runs in isolated mode (`-I`) from a fresh temporary directory, so the
    API's working directory, user site-packages and PYTHON* variables don't leak in.
    It is killed if it outlives `timeout` seconds or the request is cancelled.
    """
    with tempfile.TemporaryDirectory(prefix="vrp-solve-") as workdir:
        script_path = Path(workdir) / "solver.py"
        config_path = Path(workdir) / "config.json"
        script_path.write_text(script, encoding="utf-8")
        config_path.write_text(json.dumps(config), encoding="utf-8")

        process = await asyncio.create_subprocess_exec(
            sys.executable,
            "-I",
            str(script_path),
            str(config_path),
            cwd=workdir,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            stdout, stderr = await asyncio.wait_for(process.communicate(), timeout)
        except TimeoutError:
            raise SolverTimeoutError(f"solver ran longer than {timeout:g} s") from None
        finally:
            if process.returncode is None:
                with contextlib.suppress(ProcessLookupError):
                    process.kill()
                await process.wait()

    stderr_tail = stderr.decode(errors="replace")[-STDERR_TAIL_CHARS:]
    if process.returncode != 0:
        raise SolverProcessError(f"solver exited with code {process.returncode}", stderr_tail)
    try:
        result = json.loads(stdout)
    except ValueError:
        raise SolverProcessError("solver printed invalid JSON", stderr_tail) from None
    if not isinstance(result, dict):
        raise SolverProcessError("solver printed JSON that is not an object", stderr_tail)
    return result
