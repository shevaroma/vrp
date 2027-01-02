---
title: All fields
description: Every field of the JSON file and of the result.
---

This page lists everything that a file for **Load JSON**, the API or a downloaded script can contain. Only `locations` and `vehicles` are required. Unknown fields are rejected, so a typo can't go unnoticed.

## The file

| Field | Meaning | If left out |
|---|---|---|
| `name`, `description` | File name of the script, and a comment at its top | `generated_vrp`, none |
| `locations` | The [places](#a-location) | Required |
| `vehicles` | The [vehicles](#a-vehicle) | Required |
| `depot_id` | Where vehicles start and end by default | The first location |
| `distance_metric` | `euclidean`, `haversine`, `roads` or `matrix`. For `haversine` (straight lines) and `roads`, `x` is the longitude, `y` is the latitude, and distances are in meters | `euclidean` |
| `distance_matrix` | Distances between locations, for `matrix` | None |
| `distance_scale` | Multiplies distances and every cost before rounding to whole numbers. It only adds precision: 10 keeps one decimal | 1 |
| `speed` | Distance per unit of time | 1. Required for `haversine` when times are used, see [Real coordinates](../../data/real-coordinates/#speed). Not allowed with `roads` or a `time_matrix` |
| `time_unit` | `seconds`, `minutes` or `hours`: the unit of every time in the file, for `haversine`. The solver doesn't need it. It tells people and the app what the `speed` means, as in [Real coordinates](../../data/real-coordinates/#speed) | Unknown |
| `road_options` | How to travel, for [`roads`](#road_options) | By car, distances only |
| `time_matrix` | Travel times between locations. Replaces `speed` and the times of `roads` | None |
| `constraints` | The [rules that are on](#constraints) | None |
| `objective` | The [goals](#objective) | Shortest distance |
| `pickups_deliveries` | List of `{"pickup_id", "delivery_id"}` pairs, each served in this order by one vehicle. A pair can also have a `max_ride_time`: the [longest time](../../data/pickups-and-deliveries/#longest-ride) from the end of the pickup until the delivery starts. 0 means no limit | None |
| `keep_apart` | List of two `goods` each, such as `[["food", "paint"]]`, that [never share a vehicle](../../data/goods-kept-apart/) | None |
| `penalties` | List of `{"location_id", "penalty"}`: the stop may be skipped at that cost, a whole number above 0. Each stop can have one, but a depot can't. A penalty on either half of a pair covers the whole pair, and penalties on both halves add up | None |
| `allow_partial_solution` | Any stop may be skipped, but only as a last resort | `false` |
| `resources` | A [custom limit](#resources) | None |
| `solver_options` | [Search settings](#solver_options) | See there |

Rows and columns of tables follow the order of `locations`.

## Numbers

- **Most numbers are whole numbers.** Decimals are allowed only in `x`, `y`, `speed`, `distance_scale`, `max_route_distance`, `fixed_cost`, the `cost` of overtime, and the weights `distance` and `fixed_costs`.
- **Most numbers are 0 or more.** Only `x`, `y`, an `id` and the `usage` of a resource can be negative.
- **Some must be above 0:** `penalty`, `loading_slots`, `speed`, `distance_scale` and the `work_time` and `duration` of a break, and the `cost` of overtime.

## A location

| Field | Meaning |
|---|---|
| `id` | Whole number, different for each location. Required |
| `name` | Shown instead of the `id` |
| `x`, `y` | Position. Not needed with a distance matrix. For `haversine` and `roads`, `x` is from -180 to 180 and `y` from -90 to 90 |
| `demand` | Amount to deliver, for `capacity`. Ignored where a vehicle starts or ends |
| `service_time` | Time spent at the stop |
| `time_window` | `[earliest, latest]` time to start at the stop |
| `skills` | Skills that a vehicle must have |
| `goods` | Kind of goods, for `keep_apart`. Ignored where a vehicle starts or ends |
| `allowed_vehicle_ids` | The only vehicles that may come. An empty list allows all |
| `loading_time` | Only at a start: delays every departure from there |
| `unloading_time` | Only at an end: added to every return there |
| `loading_slots` | How many vehicles can load or unload there at once |

## A vehicle

| Field | Meaning |
|---|---|
| `id` | Whole number, different for each vehicle. Required |
| `capacity` | How much it can carry. No limit if left out |
| `start_id`, `end_id` | Where it starts and ends. The depot if left out |
| `skills` | What it can do |
| `max_route_distance`, `max_route_time` | Its own limits, instead of the common ones. 0 means no limit |
| `speed` | Its own speed, instead of the common one. Not allowed with `roads` or a `time_matrix` |
| `fixed_cost` | The cost of using it, for the `fixed_costs` goal |
| `breaks` | List of `{"duration", "time_window"}`: the length of a [break](../../data/driver-breaks/), and the `[earliest, latest]` time to start it. Both are required |
| `break_after` | `{"work_time", "duration"}`: a [break](../../data/driver-breaks/#after-some-time-at-work) of this length whenever the driver would work for longer than `work_time` without one. Both are required. Not together with `breaks`, and at most 30 breaks on a route |
| `overtime` | `{"after", "cost"}`: each unit of route time beyond `after` [costs](../../data/route-limits/#overtime) this much. Both are required |

Limits apply only to vehicles that are used.

## road_options

| Field | Meaning | If left out |
|---|---|---|
| `travel_by` | `car`, `bike` or `foot` | `car` |
| `time_unit` | `seconds`, `minutes` or `hours`: the unit of every time in the file | No travel times, only distances. Required when times are used |

## constraints

| Field | Meaning |
|---|---|
| `capacity` | `true` turns on `demand` and `capacity` |
| `time_windows` | `true` turns on `time_window` |
| `max_route_distance`, `max_route_time` | Limits for every vehicle. 0 means no limit |
| `last_in_first_out` | `true` lets a vehicle deliver only what it [picked up last](../../data/pickups-and-deliveries/#last-in-first-out). Needs `pickups_deliveries` |

## objective

`weights` holds a number for each goal. Without any weight above 0, distance counts. [Goals](../../solving/goals/) explains them.

| Weight | Numbers |
|---|---|
| `distance`, `fixed_costs` | Decimals allowed |
| `vehicles_used`, `total_time`, `minimize_max_route` | Whole numbers |
| `resource_usage` | Whole number. Needs `resources` |
| `tardiness` | Whole number. Needs `time_windows`, and allows late visits |

`minimize_max_route` uses each route's time when there is any time data (a speed, a time matrix, a `time_unit` for roads, service times, loading times, breaks, overtime or a `max_ride_time`), otherwise its distance.

## resources

| Field | Meaning |
|---|---|
| `usage` | One whole number per location, in their order. Can be negative |
| `capacities` | One whole number per vehicle, in their order |
| `name` | Any name except `Time`, `Distance`, `Capacity`, `Load`, `Route duration`, `Route work` and `Route breaks` |

## solver_options

| Field | Meaning | If left out |
|---|---|---|
| `first_solution_strategy` | How the first plan is made, one of the [OR-Tools strategies](https://developers.google.com/optimization/routing/routing_options#first_solution_strategy) | `PATH_CHEAPEST_ARC` |
| `local_search_metaheuristic` | How it is improved, one of the [OR-Tools options](https://developers.google.com/optimization/routing/routing_options#local_search_options). All but `AUTOMATIC` and `GREEDY_DESCENT` use the whole time limit, so it must be above 0 | `AUTOMATIC` |
| `time_limit_seconds` | From 0 (no limit) to 3600. The app stops after 3600 in any case | 10 |
| `log_search` | `true` prints technical messages | `false` |

## The result

This is what a downloaded script prints and what the API returns.

| Field | Meaning |
|---|---|
| `status` | `success`, `no_solution` or `error` |
| `objective` | The sum of all costs, multiplied by `distance_scale`. The internal cost of `allow_partial_solution` isn't included |
| `costs` | What the objective [consists of](#costs). Missing in the rare case that the parts don't explain the whole sum |
| `total_distance` | Distance of all routes, multiplied by `distance_scale` |
| `routes` | One for each vehicle: `vehicle_id`, `vehicle_index` (its position in the list), `used`, `location_ids` in the order they are visited, `distance`, `arrival_times` and [`time_use`](#time_use) if times are used, the `breaks` taken on the way, each with its `start` and `duration`, the `overtime` if the vehicle has that rule, `late` (the time by which its stops miss their time windows) if `tardiness` has a weight, and its [`limits`](#limits). With real roads, the API also returns `path`: for each leg, the `[longitude, latitude]` points of its line on the map |
| `dropped_location_ids` | Skipped stops |
| `warnings` | Settings that have no effect, and other things worth knowing |
| `solver_status` | Only with `no_solution`. 4 means that time ran out. Any other number means that no plan fits the limits |
| `reason` | Only with `no_solution`, and only if it's known: why no plan can work, and what helps |
| `error_type`, `message` | Only with `error`: what is wrong. `MissingRuleError` means that a downloaded script is [too old for the file](../../solving/running-the-script/#new-data-same-script) |

### costs

One entry for each goal with a weight, and for overtime and penalties if the plan has them. The `cost` of all entries adds up to the `objective`, before it's rounded to a whole number.

| Field | Meaning |
|---|---|
| `name` | A goal, such as `distance` or `minimize_max_route`, or `overtime` or `penalties` |
| `amount` | What was counted, for example the total distance or the number of skipped stops |
| `measure` | What `amount` is: `distance`, `time`, `vehicles`, `stops`, `cost` or `units` |
| `cost` | What it adds to the objective |

### time_use

Where the time of a route goes: `driving`, `service`, `loading`, `breaks` and `waiting`. Together, they are the time from its start to its end.

### limits

One entry for each limit that is on, for vehicles that are used.

| Field | Meaning |
|---|---|
| `name` | `capacity`, `resource`, `max_route_distance` or `max_route_time` |
| `used` | The most that is on board at once, or the distance or time of the route |
| `limit` | The limit of this vehicle, or `null` if it has none |

## Older files

Files made before December 2026 point at places by their position in the list, not by `id`. **Load JSON** and shared links convert them. The API and downloaded scripts reject them.

| Old name | New name |
|---|---|
| `depot_index`, `start_index`, `end_index` | `depot_id`, `start_id`, `end_id` |
| `pickup`, `delivery` | `pickup_id`, `delivery_id` |
| `node` (in `penalties`) | `location_id` |
| `nodes`, `dropped_nodes` (in the result) | `location_ids`, `dropped_location_ids` |
