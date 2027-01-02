import { DEFAULT_SPEED_KMH } from "@/lib/speed";

import type { BuilderEditors, BuilderFormValues } from "@/types/builder-models";

const DEFAULT_EDITORS: BuilderEditors = {
  locations: "",
  vehicles: "",
  distanceMatrix: "",
  pickupsDeliveries: "",
  keepApart: "",
  penalties: "",
  resources: "",
  timeMatrix: "",
};

const DEFAULT_FORM_VALUES: BuilderFormValues = {
  name: "",
  description: "",
  depot_id: null,
  distance_metric: "euclidean",
  distance_scale: 1,
  speed: null,
  speed_kmh: DEFAULT_SPEED_KMH,
  time_unit: "minutes",
  travel_by: "car",
  constraints: {
    capacity: true,
    // Preferences: applied only when the data supports them.
    time_windows: true,
    max_route_distance: null,
    max_route_time: null,
    last_in_first_out: false,
  },
  solver_options: {
    first_solution_strategy: "PATH_CHEAPEST_ARC",
    local_search_metaheuristic: "AUTOMATIC",
    time_limit_seconds: 10,
    log_search: false,
  },
  allow_partial_solution: false,
  // Distance stays in the objective when other weights are added; 0 drops it.
  objective_distance_weight: 1,
  objective_vehicles_weight: 0,
  objective_fixed_costs_weight: 0,
  objective_total_time_weight: 0,
  objective_tardiness_weight: 0,
  objective_resource_usage_weight: 0,
  objective_max_route_weight: 0,
};

export const cloneFormDefaults = (): BuilderFormValues =>
  structuredClone(DEFAULT_FORM_VALUES);

export const cloneEditorDefaults = (): BuilderEditors =>
  structuredClone(DEFAULT_EDITORS);
