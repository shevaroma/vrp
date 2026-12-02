# Backend

FastAPI service that validates a routing configuration, generates an OR-Tools solver script for it, and can run that script.

## Run

```bash
python3.13 -m venv .venv   # or: uv venv --seed --python 3.13
source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload   # API docs at http://127.0.0.1:8000/docs
```

Checks: `pytest`, `ruff check app tests`, `ruff format --check app tests`.

## API

- `POST /model/generate` returns the solver script as a `.py` download.
- `POST /model/solve` runs the script in a separate process and returns its JSON result: `success` with the routes, `no_solution` or `error`.

Both take the same configuration, with its schema at `/docs`. Worth knowing: `haversine` reads `x` as longitude and `y` as latitude and measures meters, and a `tardiness` weight makes time window ends soft.

Errors return `{"detail": {"id": …}}`, with the same id in the `X-Operation-ID` header and the logs: 422 for an invalid configuration, 413 for a body over 10 MiB, 500 for a crash. A solve also gets 503 when every solver slot is busy and 504 when it runs past its time limit, and it stops if the client disconnects.

A downloaded script runs on its own: `python generated_vrp.py config.json` prints the same JSON result.

## Settings

| Variable | Default | Purpose |
|---|---|---|
| `CORS_ALLOW_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Origins allowed to call the API |
| `LOG_LEVEL` | `INFO` | Python logging level |
| `SOLVE_MAX_TIME_LIMIT_SECONDS` | `60` | Time limit cap for a solve |
| `SOLVE_TIMEOUT_GRACE_SECONDS` | `10` | Extra time before a solve is killed |
| `SOLVE_MAX_CONCURRENCY` | `2` | Solves at once per process |
| `SOLVE_MAX_LOCATIONS` | `2000` | Most locations a solve accepts |

## Code

`app/models.py` defines the request and the result, `app/generator/` builds each script from a base template and one block per constraint, and `tests/checker.py` checks every solved result against its constraints.
