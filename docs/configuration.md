# Configuration

The JSON accepted by the API and by **Load JSON** in the builder.

## Fields

`locations` and `vehicles` are required, each with unique `id` values. Unknown fields are rejected.

| Field | Notes |
|---|---|
| `name`, `description` | Download filename and header comment |
| `locations` | `x`, `y`; optional `name` (shown instead of the `id`), `demand`, `service_time`, `time_window`, `skills`, `allowed_vehicle_ids`. Start and end locations also take `loading_slots`, `loading_time`, `unloading_time` |
| `vehicles` | Optional `capacity`, `start_id`, `end_id` (default: the depot), `skills`, `fixed_cost`, `max_route_distance`, `max_route_time`, `speed` |
| `depot_id` | Where vehicles start and end by default (default: the first location) |
| `distance_metric` | `euclidean` (default), `haversine` (`x` = longitude, `y` = latitude, meters) or `matrix` (needs `distance_matrix`) |
| `distance_scale` | Multiplies euclidean and haversine distances, and every cost, before rounding to integers (default 1). It only adds precision: 10 keeps one decimal |
| `speed`, `time_matrix` | Travel time is distance / speed (default 1), or comes from the matrix; use one. See [Speed](#speed) for real coordinates |
| `constraints` | `capacity`, `time_windows` (booleans); `max_route_distance`, `max_route_time` (0 or null = no limit) |
| `objective.weights` | `distance` (default 1), `vehicles_used`, `fixed_costs`, `total_time`, `tardiness`, `resource_usage`, `minimize_max_route`. All but `distance` and `fixed_costs` must be whole numbers. Without any weight above 0, distance counts. `minimize_max_route` uses each route's duration when there is any time data (a speed, a time matrix, service or loading times), else its distance |
| `pickups_deliveries` | `{pickup_id, delivery_id}` pairs served in order by one vehicle; with `capacity`, every location with demand must be in a pair |
| `penalties` | `{location_id, penalty}`: the visit may be skipped at that cost. A penalty on either half of a pickup and delivery pair covers the whole pair; penalties on both halves add up |
| `allow_partial_solution` | Allows dropping any stop, but only as a last resort. The internal penalty for this isn't part of the reported `objective` |
| `resources` | Custom limit: `usage` per location and `capacities` per vehicle, in list order; optional `name` |
| `solver_options` | `first_solution_strategy`, `local_search_metaheuristic`, `time_limit_seconds` (default 10), `log_search` |

Locations are referenced by their `id`, and `allowed_vehicle_ids` are vehicle `id` values. Matrix rows and columns follow the order of `locations`. `demand` on a vehicle's start or end location is ignored. A stop that no vehicle may serve (`skills`, `allowed_vehicle_ids`) is dropped if it is optional, by `penalties` or `allow_partial_solution`; otherwise the solver returns an error naming it. A `tardiness` weight (needs `time_windows`) makes window ends soft. Metaheuristics other than `AUTOMATIC` and `GREEDY_DESCENT` run until the time limit, so it must be above 0.

A `depot_id` that no vehicle starts or ends at is left out of the plan. Limits only apply to vehicles that are used.

## Speed

With `haversine`, distances are in meters, so `speed` is in meters per time unit. It is required when anything uses times:

| Times are in | 35 km/h is |
|---|---|
| seconds | 9.72 |
| minutes | 583 |
| hours | 35000 |

The builder asks for km/h and the time unit instead, and starts with 35 km/h. If half of all trips or more would round to 0 time units, the solver returns an error; use a smaller unit then.

## Results

- `warnings` lists settings that have no effect, such as a `fixed_cost` without a `fixed_costs` weight.
- If the chosen `first_solution_strategy` finds nothing, the solver tries other ways within the same time limit.
- `no_solution` with `solver_status` 4 means that time ran out: raise `time_limit_seconds` or try another strategy. Any other status means that no plan fits the limits.

## Older files

Before `id` references, `depot_index`, `start_index`, `end_index`, `pickup`, `delivery` and `node` held positions in `locations`. **Load JSON** and shared links convert them; the API and downloaded scripts reject them. Solve results changed too: `nodes` is now `location_ids`, and `dropped_nodes` is `dropped_location_ids`.

## VRP vs PDP

A configuration with `pickups_deliveries` is solved as a pickup and delivery problem: loads are signed, and each pickup comes before its delivery. Everything else is a plain VRP, including multi-depot fleets.

## Depot loading slots

- `loading_time` delays the departure of every route starting at that depot; `unloading_time` is added to every route ending there.
- `loading_slots` caps how many vehicles can load or unload at that depot at once. Loading happens at the start of a route and unloading at its end. Unused vehicles don't take a slot.
