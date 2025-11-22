# VRP Model Configurator (Backend)

Backend that validates a JSON VRP/PDP configuration and returns a fully generated [Google OR-Tools](https://developers.google.com/optimization/routing/vrp) solver tailored to the requested constraints.

## Project Layout
```bash
├── app
│   ├── generator
│   │   ├── base_template.py
│   │   ├── blocks
│   │   │   └── <constraint blocks>
│   │   ├── builder.py
│   │   └── utils
│   ├── main.py
│   ├── models.py
│   └── routers
│       ├── generate.py
│       └── service.py
├── README.md
└── requirements.txt
```
- `app/main.py` – FastAPI app factory and CORS setup.
- `app/routers/generate.py` – endpoint, payload validation, script streaming, and download headers.
- `app/generator` – block-based script builder (base template plus constraint/objective blocks).
- `app/models.py` – Pydantic schema (`RoutingConfig`) including depot-loading metadata, skills, multi-depot hints, and solver options.
- `app/blocks` – Constraint blocks defining modular logic for capacity, time windows, penalties, depot queues, and other VRP/PDP constraints.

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
| `locations`              | list                     | Each location needs `id`, `x`, `y`; optional `demand`, `service_time`, `time_window`, `skills`, `allowed_vehicle_ids`, depot loading metadata (`loading_slots`, `loading_time`, `unloading_time`). |
| `depot_index`            | int                      | Index of the primary depot in `locations`. |
| `vehicles`               | list                     | Supports `capacity`, `start_index`, `end_index`, `skills`, `fixed_cost`, `max_route_distance`, `max_route_time`, `loading_priority`. |
| `distance_metric`        | `"euclidean"` or `"matrix"` | Matrix mode requires `distance_matrix`. |
| `distance_matrix`        | square int matrix        | Optional unless `distance_metric == "matrix"`. |
| `constraints`            | object                   | Enables the following constraint blocks: • capacity – VRP non-negative load dimension • time_windows – add Time dimension with service/queue times, `max_route_time` – limit per-vehicle time cumul, `max_route_distance` – limit per-vehicle distance cumul, `skills` – use vehicle skills + allow-lists, `resource_constraints` – custom per-node usage dimension, `multi_depot` – multiple start/end nodes per vehicle, `penalties` – optional nodes via disjunctions.|
| `objective`              | object                   | `primary` target and optional `weights` (`distance`, `vehicles_used`, `fixed_costs`, `resource_usage`). |
| `pickups_deliveries`     | list[{pickup, delivery}] | Enables PDP mode automatically. |
| `penalties`              | list[{node, penalty}]    | Enables optional visits (drop penalties). |
| `resources`              | object                   | Custom resource dimension (`usage` by node, per-vehicle `capacities`, optional `name`). |
| `allow_partial_solution` | bool                     | Reserved for future partial solution support. |


## Generated Solver Anatomy

- `create_data_model(cfg)` normalizes raw JSON dictionaries before solving. This separation makes it easy to adjust preprocessing without touching the solver logic.
- `solve_from_data(data)` contains the OR-Tools model: manager/model creation, distance callbacks, registered dimension blocks, and objective configuration.
- `solve_from_config(cfg)` just composes the two helpers so you can feed dicts from Python code instead of CLI files.
- CLI `main()` keeps the previous ergonomics (`python generated_vrp.py config.json`).

## Depot Loading & Queue Modeling

1. **Detection** – if any location includes `loading_slots > 1`, `loading_time`, or `unloading_time`, the depot cumulative block is emitted.
2. **Primary strategy** – attempts IntervalVar/FixedDurationVar creation plus `AddCumulative` to impose queue capacity per depot node.
3. **Safe fallback** – if the OR-Tools build lacks those APIs, depots are duplicated (`loading_slots - 1` shadow nodes) with `_virtual_depot_of` annotations so downstream blocks stay consistent.
4. **Compatibility** – all solver calls are guarded with `hasattr` and `try/except`, preventing crashes on older releases.

## Smart VRP vs PDP Selection

`detect_use_case` analyzes the config before block assembly:

- PDP if any pickup/delivery pairs exist, service times diverge (excluding depot loading extras), vehicles start/end at different nodes, demands go negative, or multiple zero-demand non-depot nodes appear.
- VRP otherwise, enabling lighter capacity blocks and skipping pickup/delivery constraints.

This guard keeps generated scripts solvable without requiring users to understand every constraint interaction.

## Logging & Observability

Every request generates a 24-hex `id` returned via `X-Operation-ID` and in validation/error payloads.

---
