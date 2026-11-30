# Development

Set up the [backend](../backend/README.md#quickstart) and the [frontend](../frontend/README.md) first.

## API schema

`backend/app/models.py` is the single source of truth for the request format and the solve result. The frontend's zod schemas are generated from it:

```bash
cd backend && python -m app.export_openapi   # writes backend/openapi.json
cd frontend && npm run generate:api          # writes src/api/generated/
```

CI fails if either generated file is out of date.

## Checks

CI (`.github/workflows/ci.yml`) runs on every push to `main` and on pull requests:

- backend: `ruff check`, `ruff format --check`, `pytest`
- frontend: generated schema check, `npm run lint`, `npm run typecheck`, `npm test` (unit and component tests, compiled with the React Compiler), `npm run build`

Dependabot (`.github/dependabot.yml`) opens weekly grouped PRs for pip, npm and GitHub Actions updates; CI checks each one.
