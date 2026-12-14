from app.export_openapi import DEFAULT_PATH, render


def test_committed_openapi_schema_is_current() -> None:
    """The frontend's zod schemas are generated from this file; regenerate both if it fails:

    cd backend && python -m app.export_openapi
    cd frontend && npm run generate:api
    """
    assert DEFAULT_PATH.read_text(encoding="utf-8") == render()
