from __future__ import annotations

import textwrap
from typing import TYPE_CHECKING

from .base_template import BASE_TEMPLATE
from .blocks.capacity import generate_capacity_block
from .blocks.depot_loading import generate_depot_loading_block
from .blocks.max_route_distance import generate_max_route_distance_block
from .blocks.max_route_time import generate_max_route_time_block
from .blocks.objectives import generate_objectives_block
from .blocks.pdp_capacity import generate_pdp_capacity_block
from .blocks.penalties import generate_penalties_block
from .blocks.pickup_delivery import generate_pickup_delivery_block
from .blocks.resource_constraints import generate_resource_constraints_block
from .blocks.skills import generate_skills_block
from .blocks.time_windows import generate_time_window_block

if TYPE_CHECKING:
    from collections.abc import Callable

    from app.models import RoutingConfig


# Order matters only where a block reads a dimension another block may create:
# time windows run before depot loading and PDP so those see the Time dimension.
BLOCK_GENERATORS: tuple[Callable[[RoutingConfig], str], ...] = (
    generate_capacity_block,
    generate_pdp_capacity_block,
    generate_resource_constraints_block,
    generate_time_window_block,
    generate_max_route_time_block,
    generate_max_route_distance_block,
    generate_depot_loading_block,
    generate_skills_block,
    generate_penalties_block,
    generate_pickup_delivery_block,
    generate_objectives_block,
)


def _indent_block(block: str, spaces: int = 4) -> str:
    dedented = textwrap.dedent(block).strip("\n")
    return textwrap.indent(dedented, " " * spaces)


def _header(cfg: RoutingConfig) -> str:
    """Comment block with the scenario description; comments can't break the code."""
    lines = (cfg.description or "").strip().splitlines()
    return "".join(f"# {line}".rstrip() + "\n" for line in lines) + ("\n" if lines else "")


def build_script(cfg: RoutingConfig, filename: str = "generated_vrp.py") -> str:
    rendered_blocks = [block for fn in BLOCK_GENERATORS if (block := fn(cfg)).strip()]

    if rendered_blocks:
        body = "\n\n".join(_indent_block(block) for block in rendered_blocks)
    else:
        body = "    # No optional constraints were generated."

    script = (
        BASE_TEMPLATE
        .replace("__HEADER__", _header(cfg))
        .replace("__ENTRY_FILENAME__", filename)
        .replace("__BLOCKS__", body)
    )
    compile(script, filename, "exec")  # a failure here is a generator bug -> 500
    return script
