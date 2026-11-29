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
  { value: "matrix", label: "Matrix" },
];

export const editorLabels: Record<EditorKey, string> = {
  locations: "locations",
  vehicles: "vehicles",
  distanceMatrix: "distance matrix",
  pickupsDeliveries: "pickup & delivery pairs",
  penalties: "penalties",
  resources: "resources",
  timeMatrix: "travel time matrix",
};

export const DATA_PLACEHOLDERS = {
  locations: `[
  {
    "id": 0,
    "x": 0,
    "y": 0,
    "demand": 0,
    "service_time": 0,
    "time_window": [0, 100],
    "allowed_vehicle_ids": [0, 1],
    "skills": ["technician"],
    "loading_slots": 2,
    "loading_time": 5,
    "unloading_time": 5
  }
]`,
  vehicles: `[
  {
    "id": 0,
    "capacity": 15,
    "start_index": 0,
    "end_index": 0,
    "fixed_cost": 50,
    "max_route_distance": 300,
    "max_route_time": 480,
    "skills": ["technician"],
    "speed": 1
  }
]`,
  distanceMatrix: `[
  [0, 5, 7],
  [5, 0, 6],
  [7, 6, 0]
]`,
  pickupsDeliveries: `[
  { "pickup": 1, "delivery": 3 }
]`,
  penalties: `[
  { "node": 4, "penalty": 1500 }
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
