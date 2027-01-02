import {
  zFirstSolutionStrategy,
  zLocalSearchMetaheuristic,
} from "@/api/schemas";

import type { EditorKey } from "@/types/builder-models";

export const STRATEGIES = zFirstSolutionStrategy.options;
export const METAHEURISTICS = zLocalSearchMetaheuristic.options;

/** Metaheuristics that stop at the first local optimum; the others need a time limit. */
export const SELF_STOPPING_METAHEURISTICS: readonly string[] = [
  "AUTOMATIC",
  "GREEDY_DESCENT",
];

export const DISTANCE_METRICS = [
  { value: "euclidean", label: "Euclidean (coord)" },
  { value: "haversine", label: "Haversine (lon/lat, m)" },
  { value: "roads", label: "Real roads (lon/lat, m)" },
  { value: "matrix", label: "Matrix" },
];

export const TRAVEL_MODES = [
  { value: "car", label: "Car" },
  { value: "bike", label: "Bike" },
  { value: "foot", label: "On foot" },
];

export const editorLabels: Record<EditorKey, string> = {
  locations: "Locations",
  vehicles: "Vehicles",
  distanceMatrix: "Distance matrix",
  pickupsDeliveries: "Pickup & delivery pairs",
  keepApart: "Goods kept apart",
  penalties: "Penalties",
  resources: "Resource constraint",
  timeMatrix: "Travel time matrix",
};

export const DATA_PLACEHOLDERS = {
  locations: `[
  {
    "id": 100,
    "name": "Warehouse",
    "x": 0,
    "y": 0,
    "demand": 0,
    "service_time": 0,
    "time_window": [0, 100],
    "allowed_vehicle_ids": [1, 2],
    "skills": ["technician"],
    "goods": "food",
    "loading_slots": 2,
    "loading_time": 5,
    "unloading_time": 5
  }
]`,
  vehicles: `[
  {
    "id": 1,
    "capacity": 15,
    "start_id": 100,
    "end_id": 100,
    "fixed_cost": 50,
    "max_route_distance": 300,
    "max_route_time": 480,
    "skills": ["technician"],
    "speed": 1,
    "breaks": [{ "duration": 30, "time_window": [240, 300] }],
    "overtime": { "after": 420, "cost": 2 }
  },
  {
    "id": 2,
    "capacity": 15,
    "break_after": { "work_time": 270, "duration": 45 }
  }
]`,
  distanceMatrix: `[
  [0, 5, 7],
  [5, 0, 6],
  [7, 6, 0]
]`,
  pickupsDeliveries: `[
  { "pickup_id": 7, "delivery_id": 12, "max_ride_time": 45 }
]`,
  keepApart: `[
  ["food", "chemicals"]
]`,
  penalties: `[
  { "location_id": 12, "penalty": 1500 }
]`,
  resources: `{
  "name": "Fuel",
  "usage": [0, 2, 1, 3],
  "capacities": [200, 200]
}`,
  timeMatrix: `[
  [0, 12, 20],
  [12, 0, 9],
  [20, 9, 0]
]`,
} as const;
