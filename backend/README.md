# VRP Model Configurator (Backend)

Backend that validates a JSON VRP/PDP configuration and returns a fully generated [Google OR-Tools](https://developers.google.com/optimization/routing/vrp) solver tailored to the requested constraints.

## Project Layout
```bash
├── app
│   ├── generator
│   │   ├── base_template.py
│   │   ├── blocks
│   │   │   └── <constraint blocks>
│   │   └── builder.py
│   ├── main.py
│   ├── models.py
│   └── routers
│       ├── generate.py
│       └── service.py
├── tests
├── README.md
└── requirements.txt
```
- `app/main.py` – FastAPI app factory and CORS setup.
- `app/routers/generate.py` – endpoint, payload validation, script streaming, and download headers.
- `app/generator` – block-based script builder (base template plus constraint/objective blocks).
- `app/models.py` – Pydantic schema (`RoutingConfig`) including depot-loading metadata, skills, multi-depot hints, and solver options.
- `app/generator/blocks` – Constraint blocks defining modular logic for capacity, time windows, penalties, depot queues, and other VRP/PDP constraints.

## Quickstart

1. **Clone & install**
   ```bash
   git clone vrp
   cd vrp/backend
   python -m venv .venv
   source .venv/bin/activate
   pip install --upgrade pip
   pip install -r requirements.txt
   ```

2. **Run the API**
   ```bash
   uvicorn app.main:app --reload
   ```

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

## API Reference

### `POST /model/generate`

- **Body** – JSON payload conforming to `RoutingConfig` (see below).
- **Success** – stream of Python bytes (`text/x-python`) with download headers.
- **Validation failure** – `422` JSON: `{ "id": "…", "errors": [...] }`.
- **Server error** – `500` JSON with the same `id` for tracing.

## Configuration Schema Overview

| Field                     | Type                     | Notes |
|--------------------------|--------------------------|-------|
| `name`                   | string                   | Used as download filename (`generated_vrp.py` default). |
| `locations`              | list                     | Each location needs a unique `id` and `x`, `y` (euclidean); optional `demand` (int >= 0), `service_time`, `time_window`, `skills`, `allowed_vehicle_ids` (vehicle `id` values), and on start/end nodes only, depot loading metadata (`loading_slots`, `loading_time`, `unloading_time`). |
| `depot_index`            | int                      | Default start/end node for vehicles without `start_index`/`end_index`. |
| `vehicles`               | list                     | Unique `id`; supports `capacity`, `start_index`, `end_index` (multi-depot), `skills`, `fixed_cost`, `max_route_distance`, `max_route_time` (override the global limits). `loading_priority` is accepted but not used yet. |
| `distance_metric`        | `"euclidean"` or `"matrix"` | Matrix mode requires `distance_matrix`. |
| `distance_matrix`        | square int matrix        | Optional unless `distance_metric == "matrix"`. |
| `distance_scale`         | float > 0 (default 1)    | Euclidean distances are multiplied by this and rounded to integers. Configs whose distinct points would round to distance 0 are rejected; use e.g. `1000` for lat/lon. |
| `constraints`            | object                   | `capacity` – load dimension (VRP demands, or PDP pair loads); `time_windows` – hard windows, vehicles may wait; `max_route_time` – max route duration (incl. waiting); `max_route_distance` – max route distance. `0`/`null` limits mean no limit. `allow_split_deliveries` is rejected (not supported). |
| `objective`              | object                   | `weights` keys: `distance` (arc cost multiplier, default 1), `vehicles_used` (cost per used vehicle), `fixed_costs` (multiplier for `vehicle.fixed_cost`), `total_time` (route duration), `tardiness` (makes window ends soft, cost per late time unit; requires `time_windows`), `resource_usage`, `minimize_max_route`. All but `distance`/`fixed_costs` must be whole numbers. `primary` is informational. |
| `pickups_deliveries`     | list[{pickup, delivery}] | Switches to PDP mode: same vehicle, pickup before delivery. A node may appear in one pair only; depots are not allowed. |
| `penalties`              | list[{node, penalty}]    | Optional visits: the node may be dropped at that cost. |
| `resources`              | object                   | Custom resource dimension (`usage` by node, per-vehicle `capacities`, optional `name`). |
| `allow_partial_solution` | bool                     | Every non-depot node may be dropped at a large default penalty, so nodes are dropped only when they cannot all be served. Dropped nodes are listed in the result. |


## Generated Solver Anatomy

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

## Tests

```bash
pytest
```

The suite generates solvers for small configs, runs them, and checks the returned routes.

## Logging & Observability

Every request generates a 24-hex `id` returned via `X-Operation-ID` and in validation/error payloads.

---
