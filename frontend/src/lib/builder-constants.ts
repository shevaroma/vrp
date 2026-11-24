import type { EditorKey } from "@/types/builder-models";

// Must match FirstSolutionStrategy in backend/app/models.py.
export const STRATEGIES = [
  "AUTOMATIC",
  "PATH_CHEAPEST_ARC",
  "PATH_MOST_CONSTRAINED_ARC",
  "SAVINGS",
  "PARALLEL_SAVINGS",
  "CHRISTOFIDES",
  "ALL_UNPERFORMED",
  "BEST_INSERTION",
  "PARALLEL_CHEAPEST_INSERTION",
  "SEQUENTIAL_CHEAPEST_INSERTION",
  "LOCAL_CHEAPEST_INSERTION",
  "LOCAL_CHEAPEST_COST_INSERTION",
  "GLOBAL_CHEAPEST_ARC",
  "LOCAL_CHEAPEST_ARC",
  "FIRST_UNBOUND_MIN_VALUE",
];

export const OBJECTIVES = [
  { value: "distance", label: "Total distance" },
  { value: "vehicles_used", label: "Vehicles used" },
  { value: "fixed_costs", label: "Fixed costs" },
  { value: "total_time", label: "Total route time" },
  { value: "tardiness", label: "Late arrivals" },
  { value: "resource_usage", label: "Resource usage" },
  { value: "minimize_max_route", label: "Longest route" },
];

export const DISTANCE_METRICS = [
  { value: "euclidean", label: "Euclidean (coord)" },
  { value: "matrix", label: "Matrix" },
];

export const editorLabels: Record<EditorKey, string> = {
  locations: "locations",
  vehicles: "vehicles",
  distanceMatrix: "distance matrix",
  pickupsDeliveries: "pickup & delivery pairs",
  penalties: "penalties",
  resources: "resources",
};

export const DATA_PLACEHOLDERS = {
  locations: `[{
    "id": 0,
    "x": 0,
    "y": 0,
    "demand": 0,
    "service_time": 0,
    "time_window": [0, 100],
    "allowed_vehicle_ids": [0, 1],
    "skills": ["technician"],
    "is_depot": true,
    "loading_slots": 2,
    "loading_time": 5,
    "unloading_time": 5
},]`,
  vehicles: `[{
    "id": 0,
    "capacity": 15,
    "start_index": 0,
    "end_index": 0,
    "fixed_cost": 50,
    "max_route_distance": 300,
    "max_route_time": 480,
    "loading_priority": 1,
    "skills": ["technician"],
},]`,
  distanceMatrix: `[
  [0, 5, 7],
  [5, 0, 6],
  [7, 6, 0]
]`,
  pickups: `[
  { "pickup": 1, "delivery": 3 },
]`,
  penalties: `[
  { "node": 4, "penalty": 1500 },
]`,
  resources: `{
  "name": "Fuel",
  "usage": [0, 2, 1, 3],    // length must equal number of locations
  "capacities": [200, 200]  // length must equal number of vehicles
}`,
} as const;
