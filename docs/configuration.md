# Configuration

The JSON accepted by the API and by **Load JSON** in the builder.

## Fields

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
| `objective.weights` | `distance` (default 1), `vehicles_used`, `fixed_costs`, `total_time`, `tardiness`, `resource_usage`, `minimize_max_route`. All but `distance` and `fixed_costs` must be whole numbers. `minimize_max_route` uses each route's duration when times are modeled, else its distance |
| `pickups_deliveries` | `{pickup, delivery}` pairs served in order by one vehicle; with `capacity`, every location with demand must be in a pair |
| `penalties` | `{node, penalty}`: the visit may be skipped at that cost. A penalty on either half of a pickup and delivery pair covers the whole pair; penalties on both halves add up |
| `allow_partial_solution` | Allows dropping any non-depot node, at a large penalty |
| `resources` | Custom limit: `usage` per location, `capacities` per vehicle, optional `name` |
| `solver_options` | `first_solution_strategy`, `local_search_metaheuristic`, `time_limit_seconds` (default 10), `log_search` |

Fields ending in `_index`, pickup and delivery pairs, and penalty nodes are positions in `locations`; `allowed_vehicle_ids` are vehicle `id` values. `demand` on a vehicle's start or end node is ignored. A stop that no vehicle may serve (`skills`, `allowed_vehicle_ids`) is dropped if it is optional, by `penalties` or `allow_partial_solution`; otherwise the solver returns an error naming it. A `tardiness` weight (needs `time_windows`) makes window ends soft. Metaheuristics other than `AUTOMATIC` and `GREEDY_DESCENT` run until the time limit, so it must be above 0.

## VRP vs PDP

A configuration with `pickups_deliveries` is solved as a pickup and delivery problem: loads are signed, and each pickup comes before its delivery. Everything else is a plain VRP, including multi-depot fleets.

## Depot loading slots

- `loading_time` delays the departure of every route starting at that depot; `unloading_time` is added to every route ending there.
- `loading_slots` caps how many vehicles can load or unload at that depot at once. Loading happens at the start of a route and unloading at its end. Unused vehicles don't take a slot.
