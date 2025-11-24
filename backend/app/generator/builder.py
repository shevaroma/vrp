from __future__ import annotations

import textwrap
from typing import TYPE_CHECKING

from .base_template import BASE_TEMPLATE
from .blocks.capacity import generate_capacity_block
from .blocks.depot_cumulative import generate_depot_cumulative_block
from .blocks.max_route_distance import generate_max_route_distance_block
from .blocks.max_route_time import generate_max_route_time_block
from .blocks.multi_depot import generate_multi_depot_block
from .blocks.objectives import generate_objectives_block
from .blocks.pdp_capacity import generate_pdp_capacity_block
from .blocks.penalties import generate_penalties_block
from .blocks.pickup_delivery import generate_pickup_delivery_block
from .blocks.resource_constraints import generate_resource_constraints_block
from .blocks.skills import generate_skills_block
from .blocks.time_windows import generate_time_window_block
from .utils.use_case_detection import detect_use_case

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

    from app.models import RoutingConfig


type RawValue = dict[str, RawValue] | list[RawValue] | str | int | float | bool | None
type WrappedValue = (
    BlockContext | dict[str, WrappedValue] | list[WrappedValue] | str | int | float | bool | None
)


class BlockContext(dict):
    __slots__ = ()

    def __getattr__(self, item: str) -> WrappedValue:
        try:
            return self[item]
        except KeyError as exc:
            raise AttributeError(item) from exc

    def __setattr__(self, key: str, value: WrappedValue) -> None:
        self[key] = value


def _wrap(value: RawValue) -> WrappedValue:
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
    use_case = detect_use_case(cfg)

    block_generators: list[Callable[[BlockContext], str]] = [
        generate_depot_cumulative_block,
        generate_multi_depot_block,
        generate_penalties_block,
        generate_resource_constraints_block,
    ]

    # capacity vs pdp capacity
    if use_case == "pdp":
        block_generators.append(generate_pdp_capacity_block)
    else:
        block_generators.append(generate_capacity_block)

    # time-based constraints
    block_generators += [
        generate_time_window_block,
        generate_max_route_time_block,
        generate_max_route_distance_block,
    ]

    block_generators.append(generate_skills_block)

    if use_case == "pdp":
        block_generators.append(generate_pickup_delivery_block)

    block_generators.append(generate_objectives_block)
    rendered_blocks = _filter_blocks([fn(ctx) for fn in block_generators])

    if rendered_blocks:
        body = "\n\n".join(_indent_block(block) for block in rendered_blocks)
    else:
        body = "    # No optional constraints were generated."

    script = BASE_TEMPLATE.replace("__ENTRY_FILENAME__", filename).replace("__BLOCKS__", body)

    if validate:
        compile(script, filename, "exec")

    return script
