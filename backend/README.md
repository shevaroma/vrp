# VRP Model Configurator (Backend)

Backend that validates a JSON VRP/PDP configuration and returns a fully generated [Google OR-Tools](https://developers.google.com/optimization/routing/vrp) solver tailored to the requested constraints, or runs that solver and returns its routes.

## Project Layout
```bash
├── app
│   ├── generator
│   │   ├── base_template.py
│   │   ├── blocks
│   │   │   └── <constraint blocks>
│   │   └── builder.py
│   ├── export_openapi.py
│   ├── main.py
│   ├── models.py
│   ├── solver_process.py
│   └── routers
│       ├── generate.py
│       ├── service.py
│       └── solve.py
├── tests
├── openapi.json
├── README.md
├── requirements.txt
└── requirements-dev.txt
```
- `app/main.py` – FastAPI app, CORS, operation ids, logging, and error responses.
- `app/routers/generate.py` – the generate endpoint and download headers.
- `app/routers/solve.py` – the solve endpoint: time limit cap, concurrency limit, and error responses.
- `app/solver_process.py` – runs a generated script in a child process with a wall-clock timeout.
- `app/export_openapi.py` – writes `openapi.json`, which the frontend generates its zod schemas from (a test fails if it is stale).
- `app/generator` – block-based script builder (base template plus constraint/objective blocks).
- `app/models.py` – Pydantic schemas: `RoutingConfig`, the single source of truth for the request format (unknown fields are rejected), and the solve result models (`SolveSuccess`, `SolveNoSolution`, `SolveError`).
- `app/generator/blocks` – Constraint blocks defining modular logic for capacity, time windows, penalties, depot queues, and other VRP/PDP constraints.

## Quickstart

1. **Clone & install**
   ```bash
   git clone https://github.com/shevaroma/vrp.git
   cd vrp/backend
   python3.13 -m venv .venv   # or: uv venv --seed --python 3.13
   source .venv/bin/activate
   pip install --upgrade pip
   pip install -r requirements-dev.txt   # or requirements.txt for runtime only
   ```

2. **Run the API**
   ```bash
   uvicorn app.main:app --reload
   ```

   Environment variables:

   | Variable             | Default                                         | Purpose |
   |----------------------|-------------------------------------------------|---------|
   | `CORS_ALLOW_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000`   | Comma-separated origins allowed to call the API (the frontend's URL). |
   | `LOG_LEVEL`          | `INFO`                                          | Python logging level. |
   | `SOLVE_MAX_TIME_LIMIT_SECONDS` | `60`                                  | Cap on `solver_options.time_limit_seconds` for `POST /model/solve` (`0`, no limit, gets the cap too). |
   | `SOLVE_TIMEOUT_GRACE_SECONDS`  | `10`                                  | The solver process is killed this long after its time limit. |
   | `SOLVE_MAX_CONCURRENCY`        | `2`                                   | Solves running at once per API process; more get `503`. |
   | `SOLVE_MAX_LOCATIONS`          | `2000`                                | Most locations `POST /model/solve` accepts; larger configs get `422`. |

   Interactive API docs with the full request schema are at http://127.0.0.1:8000/docs.

3. **Generate a solver (downloads a .py file)**
   ```bash
   curl -X POST http://127.0.0.1:8000/model/generate \
     -H "Content-Type: application/json" \
     --data-binary @<name_file.json> \
     -o generated_vrp.py
   ```

   Response headers include `Content-Disposition: attachment; filename="generated_vrp.py"` and `X-Operation-ID` for log correlation. Validation errors return HTTP 422 with a JSON body that references the same operation ID.

4. **Run the generated solver**
   ```bash
   python generated_vrp.py <name_file.json>
   ```

   Or let the API run it and return the result:
   ```bash
   curl -X POST http://127.0.0.1:8000/model/solve \
     -H "Content-Type: application/json" \
     --data-binary @<name_file.json>
   ```

## API Reference

### `POST /model/generate`

- **Body** – JSON payload conforming to `RoutingConfig` (see below).
- **Success** – Python script (`text/x-python`) with download headers.
- **Validation failure** – `422` JSON: `{ "detail": { "id": "…", "errors": [...] } }`.
- **Body too large** (over 10 MiB, with or without a `Content-Length` header) – `413` JSON with the same shape and an `error` message.
- **Server error** – `500` JSON: `{ "detail": { "id": "…", "error": "…" } }`.

### `POST /model/solve`

Generates the same script and runs it in a separate Python process (`python -I solver.py config.json` in a temporary directory), so a slow or crashing solve can't take the API down with it.

- **Body** – the same `RoutingConfig` payload.
- **Success** – `200` with the script's JSON result (see [Result Format](#result-format)), typed in OpenAPI as `SolveSuccess`, `SolveNoSolution` or `SolveError` by `status`. `no_solution` and `error` are results, not HTTP errors.
- **Time limit** – `solver_options.time_limit_seconds` is capped at `SOLVE_MAX_TIME_LIMIT_SECONDS` (60 s by default); `0` (no limit) gets the cap as well.
- **Timeout** – the process is killed if it runs `SOLVE_TIMEOUT_GRACE_SECONDS` past that limit: `504` `{ "detail": { "id": "…", "error": "…" } }`.
- **Size** – at most `SOLVE_MAX_LOCATIONS` locations (2,000 by default); larger configs get `422`. Memory grows with the square of the location count: about 0.6 GiB at 2,000, 1.5 GiB at 4,000.
- **Busy** – at most `SOLVE_MAX_CONCURRENCY` solves run at once per API process; further requests get `503` with `Retry-After` instead of queueing.
- **Cancelled** – if the client disconnects, the process is stopped and its slot freed (logged as `499`).
- **Crash** – a non-zero exit or output that isn't a valid result: `500` with the same shape; the process's stderr is logged under the operation id.
- **Validation failure** – `422`, as for `/model/generate`.

Limits: up to 10,000 locations, 1,000 vehicles and a 3,600 s solver time limit. Coordinates, quantities, costs and weights go up to 2^53 - 1, and distances, times, demands and vehicle costs may not add up past 2^62 (the solver uses 64-bit integers). `solver_options.first_solution_strategy` accepts the OR-Tools strategies that work without extra setup (see `FirstSolutionStrategy` in `app/models.py`; `EVALUATOR_STRATEGY` and `SWEEP` are rejected, and `CHRISTOFIDES` can't be combined with negative resource `usage` and a `resource_usage` weight, which make costs negative). `solver_options.local_search_metaheuristic` defaults to `AUTOMATIC`, which stops at the first local optimum; `GUIDED_LOCAL_SEARCH`, `SIMULATED_ANNEALING`, `TABU_SEARCH` and `GENERIC_TABU_SEARCH` keep improving the routes until `time_limit_seconds`, so they need a limit above 0.

## Configuration Schema Overview

| Field                     | Type                     | Notes |
|--------------------------|--------------------------|-------|
| `name`                   | string                   | Used as download filename (`generated_vrp.py` default). |
| `description`            | string                   | Written as comment lines at the top of the generated script (no NUL characters). |
| `locations`              | list                     | Each location needs a unique `id` and `x`, `y` (euclidean); optional `demand` (int >= 0), `service_time`, `time_window`, `skills`, `allowed_vehicle_ids` (vehicle `id` values), and on start/end nodes only, depot loading metadata (`loading_slots`, `loading_time`, `unloading_time`). |
| `depot_index`            | int                      | Default start/end node for vehicles without `start_index`/`end_index`. |
| `vehicles`               | list                     | Unique `id`; supports `capacity`, `start_index`, `end_index` (multi-depot), `skills`, `fixed_cost`, `max_route_distance`, `max_route_time` (override the global limits), `speed` (overrides the global `speed`). |
| `distance_metric`        | `"euclidean"`, `"haversine"` or `"matrix"` | `haversine` reads `x` as longitude and `y` as latitude (degrees) and uses great-circle distances in meters. Matrix mode requires `distance_matrix`. |
| `distance_matrix`        | square int matrix        | Optional unless `distance_metric == "matrix"`. |
| `distance_scale`         | float > 0 (default 1)    | Euclidean/haversine distances are multiplied by this and rounded to integers; travel times and `max_route_distance` use unscaled distances. Configs whose distinct points would round to distance 0 are rejected (e.g. raw lat/lon with `euclidean`: use `haversine` or a larger scale). |
| `speed`                  | float > 0 (default 1)    | Unscaled distance units per time unit: travel time = distance / speed. Vehicles can override it. |
| `time_matrix`            | square int matrix        | Travel times between locations; replaces distance / speed (can't be combined with `speed`). |
| `constraints`            | object                   | `capacity` – load dimension (VRP demands, or PDP pair loads: every location with demand must be in a pair); `time_windows` – hard windows, vehicles may wait; `max_route_time` – max route duration (incl. waiting); `max_route_distance` – max route distance. `0`/`null` limits mean no limit. |
| `objective`              | object                   | `weights` keys: `distance` (arc cost multiplier, default 1), `vehicles_used` (cost per used vehicle), `fixed_costs` (multiplier for `vehicle.fixed_cost`), `total_time` (route duration), `tardiness` (makes window ends soft, cost per late time unit; requires `time_windows`), `resource_usage`, `minimize_max_route`. All but `distance`/`fixed_costs` must be whole numbers. |
| `pickups_deliveries`     | list[{pickup, delivery}] | Switches to PDP mode: same vehicle, pickup before delivery. A node may appear in one pair only; depots are not allowed. |
| `penalties`              | list[{node, penalty}]    | Optional visits: the node may be dropped at that cost. |
| `resources`              | object                   | Custom resource dimension (`usage` by node, per-vehicle `capacities`, optional `name`). |
| `solver_options`         | object                   | `first_solution_strategy` (default `PATH_CHEAPEST_ARC`), `local_search_metaheuristic` (default `AUTOMATIC`), `time_limit_seconds` (default 10, `0` = no limit), `log_search`. |
| `allow_partial_solution` | bool                     | Every non-depot node may be dropped. Its penalty exceeds the cost of any solution that serves every node, so nodes are dropped only when serving all of them is infeasible. Dropped nodes are listed in the result. |


## Generated Solver Anatomy

- Distance, travel time, demand and resource data are passed to OR-Tools as matrices and vectors (`RegisterTransitMatrix`, `RegisterUnaryTransitVector`) instead of Python callbacks. Extra matrices (weighted arc costs, travel times per speed) share a budget of `MATRIX_ENTRY_BUDGET` entries; past it they fall back to callbacks.
- The first comment lines say how to run the script, followed by the scenario `description`.
- `create_data_model(cfg)` normalizes raw JSON dictionaries before solving. This separation makes it easy to adjust preprocessing without touching the solver logic.
- `solve_from_data(data)` contains the OR-Tools model: manager/model creation, distance callbacks, registered dimension blocks, and objective configuration.
- `solve_from_config(cfg)` just composes the two helpers so you can feed dicts from Python code instead of CLI files.
- CLI `main()` keeps the previous ergonomics (`python generated_vrp.py config.json`).

## Depot Loading Slots

- `loading_time` is added to the departure time of every route starting at that depot; `unloading_time` is added to every route ending there.
- With `loading_slots`, each vehicle gets a loading interval at its route start and an unloading interval at its route end. A cumulative constraint allows at most `loading_slots` overlapping intervals per depot. Unused vehicles don't take a slot.

## VRP vs PDP

Configs with `pickups_deliveries` are solved as pickup & delivery problems (signed loads, pickup-before-delivery precedence). Everything else is a plain VRP, including multi-depot fleets.

## Result Format

The generated solver prints JSON: `status` (`success`, `no_solution`, `error`), `objective`, `total_distance`, `routes` (per vehicle: `vehicle_id`, `vehicle_index`, `used`, `nodes`, `distance`, and `arrival_times` when a Time dimension exists) and `dropped_nodes`.

## Tests & Linting

```bash
pytest
ruff check app tests
ruff format app tests
```

CI (`.github/workflows/ci.yml`) runs the same commands on every push to `main` and on pull requests.

The suite generates solvers for small configs, runs them, and checks the returned routes. Every successful result is also checked against all of its constraints by an independent checker (`tests/checker.py`), and 200 seeded random configs combine every feature (`tests/test_random_configs.py`). Instances small enough to enumerate are compared with their exact optimum (`tests/test_optimality.py`).

## Logging & Observability

Every request gets a 24-hex operation `id`, returned in the `X-Operation-ID` header (exposed to browsers via CORS) and in error payloads. The `vrp` logger writes one line per request (`op=<id> METHOD path -> status in Nms`), plus validation failures and full tracebacks for unexpected errors, all tagged with the same `op=<id>`.

---
