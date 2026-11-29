# VRP Model Configurator

Describe a vehicle routing problem (locations, vehicles, constraints, objectives) and download a ready-to-run [Google OR-Tools](https://developers.google.com/optimization/routing) solver script for it, or solve it in the app and see the routes on a map.

![Demo: entering a routing problem in the builder, downloading the generated solver, and running it](docs/demo.gif)

| Folder      | What it is |
|-------------|------------|
| `backend/`  | FastAPI service: validates the configuration, generates the solver script, and runs it on request. See [backend/README.md](backend/README.md). |
| `frontend/` | Next.js builder UI: edit the configuration, preview the request, download the script or solve it and plot the routes. See [frontend/README.md](frontend/README.md). |

## Quickstart

```bash
# backend (Python 3.13) -> http://127.0.0.1:8000, API docs at /docs
cd backend
python3.13 -m venv .venv   # or: uv venv --seed --python 3.13
source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```

```bash
# frontend (Node 26) -> http://localhost:3000
cd frontend
npm ci
npm run dev
```

Run a downloaded script with `python generated_vrp.py config.json`; it prints the routes as JSON.

Or click **Solve** in the builder: the backend generates the same script, runs it in a separate process (`POST /model/solve`) and the page shows the objective, total distance, each vehicle's route and any dropped locations, with a map of the routes for euclidean and haversine coordinates. In-app solves cap the solver time limit (60 s by default) and run at most two at a time per API process; see the `SOLVE_*` variables in [backend/README.md](backend/README.md).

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
