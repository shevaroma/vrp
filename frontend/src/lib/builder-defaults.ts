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
  constraints: {
    capacity: true,
    time_windows: false,
    allow_split_deliveries: false,
    max_route_distance: null,
    max_route_time: null,
  },
  solver_options: {
    first_solution_strategy: "PATH_CHEAPEST_ARC",
    time_limit_seconds: null,
    log_search: false,
  },
  allow_partial_solution: false,
  objective_primary: "distance",
  objective_distance_weight: 0,
  objective_vehicles_weight: 0,
  objective_fixed_costs_weight: 0,
};

export const cloneFormDefaults = (): BuilderFormValues =>
  deepClone(DEFAULT_FORM_VALUES);

export const cloneEditorDefaults = (): BuilderEditors =>
  deepClone(DEFAULT_EDITORS);

export const defaultFormValues = cloneFormDefaults();
export const defaultEditors = cloneEditorDefaults();

export { deepClone };
