# Backend

FastAPI service that turns a JSON routing [configuration](../docs/configuration.md) into a ready-to-run [Google OR-Tools](https://developers.google.com/optimization/routing) solver, and can run it.

## Run

Requires Python 3.13. From `backend/`:

```bash
python3.13 -m venv .venv   # or: uv venv --seed --python 3.13
source .venv/bin/activate
pip install -r requirements-dev.txt   # or requirements.txt for runtime only
uvicorn app.main:app --reload
```

- `POST /model/generate` downloads the solver as a `.py` file; run it with `python <file>.py config.json`.
- `POST /model/validate` only checks a configuration: 204 if it is valid, 422 with the errors if not.
- `POST /model/solve` runs it and returns the routes. It answers 200 even without a solution, so check `status`.

Interactive API docs with the full schema: http://127.0.0.1:8000/docs.

## Settings

Environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `CORS_ALLOW_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated origins allowed to call the API |
| `LOG_LEVEL` | `INFO` | Python logging level |
| `SOLVE_MAX_TIME_LIMIT_SECONDS` | `60` | Time limit cap for a solve; also applies to 0 (no limit) |
| `SOLVE_TIMEOUT_GRACE_SECONDS` | `10` | Extra time before a solve is killed |
| `SOLVE_MAX_CONCURRENCY` | `2` | Solves at once per process |
| `SOLVE_MAX_LOCATIONS` | `2000` | Most locations a solve accepts |
