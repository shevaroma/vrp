from __future__ import annotations

import textwrap
from collections.abc import Callable, Iterable

from app.models import RoutingConfig

from .base_template import BASE_TEMPLATE
from .blocks.capacity import generate_capacity_block
from .blocks.distance import generate_distance_block
from .blocks.logging import generate_logging_block
from .blocks.max_route_distance import generate_max_route_distance_block
from .blocks.max_route_time import generate_max_route_time_block
from .blocks.multi_depot import generate_multi_depot_block
from .blocks.objectives import generate_objectives_block
from .blocks.objectives_primary import generate_primary_objective_comment
from .blocks.penalties import generate_penalties_block
from .blocks.pickup_delivery import generate_pickup_delivery_block
from .blocks.resource_constraints import generate_resource_constraints_block
from .blocks.skills import generate_skills_block
from .blocks.time_windows import generate_time_window_block


class BlockContext(dict):
    """Dictionary with attribute access convenience for generator blocks."""

    __slots__ = ()

    def __getattr__(self, item):
        try:
            return self[item]
        except KeyError as exc:
            raise AttributeError(item) from exc

    def __setattr__(self, key, value):
        self[key] = value


def _wrap(value):
    if isinstance(value, dict):
        return BlockContext({k: _wrap(v) for k, v in value.items()})
    if isinstance(value, list):
        return [_wrap(v) for v in value]
    return value


def _build_block_context(cfg: RoutingConfig) -> BlockContext:
    data = cfg.model_dump(mode="python")
    context = _wrap(data)
    context["_raw"] = cfg
    return context


def _indent_block(block: str, spaces: int = 4) -> str:
    """Normalize snippet indentation before shifting it into the template."""
    if not block or not block.strip():
        return ""

    dedented = textwrap.dedent(block).strip("\n")
    return textwrap.indent(dedented, " " * spaces)


def _filter_blocks(blocks: Iterable[str]) -> list[str]:
    return [block for block in blocks if block and block.strip()]


def build_script(
    cfg: RoutingConfig, filename: str = "generated_vrp.py", validate: bool = True
) -> str:
    ctx = _build_block_context(cfg)

    distance_block = generate_distance_block(ctx)
    distance_section = (
        _indent_block(distance_block)
        if distance_block and distance_block.strip()
        else "    # Distance block not provided."
    )

    block_generators: list[Callable[[BlockContext], str]] = [
        generate_logging_block,
        generate_multi_depot_block,
        generate_primary_objective_comment,
        generate_objectives_block,
        generate_penalties_block,
        generate_resource_constraints_block,
        generate_capacity_block,
        generate_time_window_block,
        generate_max_route_time_block,
        generate_max_route_distance_block,
        generate_skills_block,
        generate_pickup_delivery_block,
    ]

    rendered_blocks = _filter_blocks([fn(ctx) for fn in block_generators])
    if rendered_blocks:
        body = "\n\n".join(_indent_block(block) for block in rendered_blocks)
    else:
        body = "    # No optional constraints were generated."

    script = (
        BASE_TEMPLATE.replace("__ENTRY_FILENAME__", filename)
        .replace("__DISTANCE_BLOCK__", distance_section)
        .replace("__BLOCKS__", body)
    )

    if validate:
        compile(script, filename, "exec")

    return script
