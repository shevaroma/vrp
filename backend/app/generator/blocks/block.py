from typing import NamedTuple


class Block(NamedTuple):
    """Code for some settings of `used_settings`; the script runs it only when one is in use."""

    settings: tuple[str, ...]
    code: str
