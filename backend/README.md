# Backend

FastAPI service that validates a JSON vehicle routing (VRP) or pickup and delivery (PDP) configuration, generates a tailored [Google OR-Tools](https://developers.google.com/optimization/routing) solver for it, and can run that solver.

## Run

Requires Python 3.13. From the repository root:

```bash
cd backend
python3.13 -m venv .venv   # or: uv venv --seed --python 3.13
source .venv/bin/activate
pip install -r requirements-dev.txt   # or requirements.txt for runtime only
uvicorn app.main:app --reload
```

The API runs at http://127.0.0.1:8000, with interactive docs and the full schema at `/docs`.

## Try it

Save this as `config.json` in `backend/`:

```json
{
  "locations": [
    {"id": 0, "x": 0, "y": 0},
    {"id": 1, "x": 2, "y": 3, "demand": 4},
    {"id": 2, "x": 5, "y": 1, "demand": 3}
  ],
  "vehicles": [{"id": 0, "capacity": 10}],
  "constraints": {"capacity": true}
}
```

In a second terminal, from `backend/` with the virtual environment active:

```bash
# solve through the API
curl http://127.0.0.1:8000/model/solve -H "Content-Type: application/json" -d @config.json

# or download the solver and run it yourself
curl http://127.0.0.1:8000/model/generate -H "Content-Type: application/json" -d @config.json -o generated_vrp.py
python generated_vrp.py config.json
```

## API

| Endpoint | Returns |
|---|---|
| `POST /model/generate` | The solver as a `.py` download |
| `POST /model/solve` | The JSON result of running that solver in a separate process |

A result has a `status`:

- `success`: `objective`, `total_distance`, `dropped_nodes` and one entry in `routes` per vehicle (`vehicle_id`, `vehicle_index`, `used`, `nodes`, `distance`, and `arrival_times` when time is modeled)
- `no_solution`: `solver_status`, the OR-Tools status code
- `error`: `error_type` and `message`

All three are returned with HTTP 200. HTTP errors return `{"detail": {"id": …}}`; the same id is in the `X-Operation-ID` header and the logs.

| Code | Cause |
|---|---|
| 422 | Invalid configuration, or too many locations to solve |
| 413 | Body over 10 MiB |
| 500 | Server or solver crash |
| 503 | All solver slots busy (solve only); see `Retry-After` |
| 504 | Solve ran past its timeout (solve only) |

A solve also stops if the client disconnects.

## Configuration

`locations` and `vehicles` are required, each with unique `id` values. Unknown fields are rejected.

| Field | Notes |
|---|---|
| `name`, `description` | Download filename and header comment |
| `locations` | `x`, `y`; optional `demand`, `service_time`, `time_window`, `skills`, `allowed_vehicle_ids`. Start and end nodes also take `loading_slots`, `loading_time`, `unloading_time` |
| `vehicles` | Optional `capacity`, `start_index`, `end_index`, `skills`, `fixed_cost`, `max_route_distance`, `max_route_time`, `speed` |
| `depot_index` | Default start and end node (default 0) |
| `distance_metric` | `euclidean` (default), `haversine` (`x` = longitude, `y` = latitude, meters) or `matrix` (needs `distance_matrix`) |
| `distance_scale` | Multiplies euclidean and haversine distances before rounding to integers (default 1) |
| `speed`, `time_matrix` | Travel time is distance / speed (default 1), or comes from the matrix; use one |
| `constraints` | `capacity`, `time_windows` (booleans); `max_route_distance`, `max_route_time` (0 or null = no limit) |
| `objective.weights` | `distance` (default 1), `vehicles_used`, `fixed_costs`, `total_time`, `tardiness`, `resource_usage`, `minimize_max_route`. All but `distance` and `fixed_costs` must be whole numbers |
| `pickups_deliveries` | `{pickup, delivery}` pairs served in order by one vehicle; with `capacity`, every location with demand must be in a pair |
| `penalties` | `{node, penalty}`: the visit may be skipped at that cost |
| `allow_partial_solution` | Allows dropping any non-depot node, at a large penalty |
| `resources` | Custom limit: `usage` per location, `capacities` per vehicle, optional `name` |
| `solver_options` | `first_solution_strategy`, `local_search_metaheuristic`, `time_limit_seconds` (default 10), `log_search` |

Fields ending in `_index`, pickup and delivery pairs, and penalty nodes are positions in `locations`; `allowed_vehicle_ids` are vehicle `id` values. A `tardiness` weight (needs `time_windows`) makes window ends soft. Metaheuristics other than `AUTOMATIC` and `GREEDY_DESCENT` run until the time limit, so it must be above 0.

## VRP vs PDP

A configuration with `pickups_deliveries` is solved as a pickup and delivery problem: loads are signed, and each pickup comes before its delivery. Everything else is a plain VRP, including multi-depot fleets.

## Depot loading slots

- `loading_time` delays the departure of every route starting at that depot; `unloading_time` is added to every route ending there.
- `loading_slots` caps how many vehicles can load or unload at that depot at once. Loading happens at the start of a route and unloading at its end. Unused vehicles don't take a slot.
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

## Code

| Path | Contents |
|---|---|
| `app/main.py` | App setup, CORS, logging, error responses |
| `app/routers/` | The two endpoints |
| `app/models.py` | Request and result schemas, the source of truth for the [frontend's schemas](../docs/development.md#api-schema) |
| `app/generator/` | Builds each script from a base template and constraint blocks |
| `app/solver_process.py` | Runs a script in a child process with a timeout |
| `tests/` | Generates and runs solvers; `checker.py` verifies their routes |

## Checks

```bash
pytest
ruff check app tests
ruff format --check app tests
```
