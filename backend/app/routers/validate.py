from fastapi import APIRouter, status

from app.models import RoutingConfig

router = APIRouter()


@router.post(
    "/validate",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={422: {"description": "Invalid configuration: `{detail: {id, errors}}`."}},
)
async def validate(_cfg: RoutingConfig) -> None:
    """Report what is wrong with a configuration, without solving it."""
