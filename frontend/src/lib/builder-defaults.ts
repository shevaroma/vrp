import type { BuilderEditors, BuilderFormValues } from "@/types/builder-models";

const deepClone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const DEFAULT_EDITORS: BuilderEditors = {
  locations: "",
  vehicles: "",
  distanceMatrix: "",
  pickupsDeliveries: "",
  penalties: "",
  resources: "",
};

const DEFAULT_FORM_VALUES: BuilderFormValues = {
  name: "",
  description: "",
  depot_index: 0,
  distance_metric: "euclidean",
  distance_scale: 1,
  constraints: {
    capacity: true,
    // Preferences: applied only when the data supports them.
    time_windows: true,
    max_route_distance: null,
    max_route_time: null,
  },
  solver_options: {
    first_solution_strategy: "PATH_CHEAPEST_ARC",
    time_limit_seconds: 10,
    log_search: false,
  },
  allow_partial_solution: false,
  objective_primary: "distance",
  objective_distance_weight: 0,
  objective_vehicles_weight: 0,
  objective_fixed_costs_weight: 0,
  objective_total_time_weight: 0,
  objective_tardiness_weight: 0,
  objective_resource_usage_weight: 0,
  objective_max_route_weight: 0,
};

export const cloneFormDefaults = (): BuilderFormValues =>
  deepClone(DEFAULT_FORM_VALUES);

export const cloneEditorDefaults = (): BuilderEditors =>
  deepClone(DEFAULT_EDITORS);

export { deepClone };
