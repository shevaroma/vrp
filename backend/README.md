# VRP Model Configurator (Backend)

Backend for a service that generates custom Vehicle Routing Problem (VRP) solver scripts using [Google OR-Tools](https://developers.google.com/optimization/routing/vrp). It validates a JSON from frontend configuration and returns a ready-to-run Python solver tailored to the requested constraints.

## Quickstart

1. **Clone & install**
   ```bash
   git clone vrp
   cd backend
   python -m venv .venv
   source .venv/bin/activate
   pip install --upgrade pip
   pip install -r requirements.txt
   ```

2. **Run the API**
   ```bash
   uvicorn app.main:app --reload
   ```

3. **Generate a solver**
   ```bash
   curl -X POST http://127.0.0.1:8000/generate \
     -H "Content-Type: application/json" \
     -d @examples/simple_vrp.json
   ```

4. **Sample response**
   ```json
   {
     "trace_id": "c4e1f5d4bb2f45d29f51c2b7218b0f7c",
     "filename": "example_vrp.py",
     "code": "#!/usr/bin/env python3\n\"\"\"...\n"
   }
   ```

Save the returned `code` to `example_vrp.py`, then run:

```bash
python example_vrp.py examples/simple_vrp.json
```

## API

### `POST /generate`

- **Request body**: JSON adhering to the `RoutingConfig` schema (see below).
- **Success (200)**: `{ "trace_id", "filename", "code" }`
- **Validation error (422)**: `{ "trace_id", "errors": [...] }`
- **Other errors** include the same `trace_id` for log correlation.

## Configuration Schema Overview

| Field                      | Type              | Notes |
|---------------------------|-------------------|-------|
| `name`                    | string            | Output filename (default `generated_vrp.py`) |
| `locations`               | list              | Each location needs `id`, `x`, `y`; optional `demand`, `service_time`, `time_window`, `skills`, `allowed_vehicle_ids` |
| `depot_index`             | int               | Index into `locations` |
| `vehicles`                | list              | Each vehicle supports optional `capacity`, `start_index`, `end_index`, `skills`, `fixed_cost`, `max_route_distance`, `max_route_time` |
| `distance_metric`         | `"euclidean"` or `"matrix"` |
| `distance_matrix`         | square int matrix | Required when `distance_metric == "matrix"` |
| `constraints`             | object            | Flags & limits (see below) |
| `objective`               | object            | `primary`, `weights` dict (`distance`, `vehicles_used`, `fixed_costs`) |
| `solver_options`          | object            | `first_solution_strategy`, `time_limit_seconds`, `log_search` |
| `pickups_deliveries`      | list[{pickup, delivery}] |
| `penalties`               | list[{node, penalty}] |
| `resources`               | object            | `usage` per location, `capacities` per vehicle, optional `name` |
| `allow_partial_solution`  | bool              | Reserved |

## Example Configuration Snippet

```json
{
  "name": "fleet_demo",
  "locations": [
    {"id": 0, "x": 0, "y": 0},
    {"id": 1, "x": 2, "y": 3, "demand": 2, "time_window": [0, 600]}
  ],
  "depot_index": 0,
  "vehicles": [
    {"id": 0, "capacity": 5, "start_index": 0, "end_index": 0}
  ],
  "constraints": {
    "capacity": true,
    "time_windows": true,
    "max_route_time": 1200
  },
  "objective": {
    "primary": "distance",
    "weights": {"distance": 1.0, "vehicles_used": 100}
  },
  "solver_options": {
    "first_solution_strategy": "PATH_CHEAPEST_ARC",
    "time_limit_seconds": 5,
    "log_search": false
  }
}
```

## Logging & Observability

Every `/generate` call emits a `trace_id` in responses for possible future logging etc.

---
