import type { z } from "zod";

import type { builderFormSchema } from "@/schemas/builder-form";

export type DistanceMetric = "euclidean" | "matrix";

export type Constraints = {
  capacity: boolean;
  time_windows: boolean;
  max_route_distance: number | null;
  max_route_time: number | null;
  allow_split_deliveries: boolean;
};

export type Vehicle = {
  id: number;
  capacity?: number | null;
  start_index?: number | null;
  end_index?: number | null;
  fixed_cost?: number | null;
  max_route_distance?: number | null;
  max_route_time?: number | null;
  skills?: string[] | null;
  loading_priority?: number | null;
};

export type Location = {
  id: number;
  x?: number | null;
  y?: number | null;
  demand?: number | string | null;
  service_time?: number | null;
  time_window?: [number, number] | null;
  skills?: string[] | null;
  allowed_vehicle_ids?: number[] | null;
  is_depot?: boolean;
  loading_slots?: number | null;
  loading_time?: number | null;
  unloading_time?: number | null;
};

export type PickupDelivery = {
  pickup: number;
  delivery: number;
};

export type PenaltyNode = {
  node: number;
  penalty: number;
};

export type ResourceConstraint = {
  usage: number[];
  capacities: number[];
  name?: string | null;
};

export type SolverOptions = {
  first_solution_strategy: string;
  time_limit_seconds: number | null;
  log_search: boolean;
};

export type Objective = {
  primary: string | null;
  weights: Record<string, number>;
};

export type RoutingConfigPayload = {
  name: string;
  description?: string | null;
  locations: Location[];
  depot_index: number;
  vehicles: Vehicle[];
  distance_metric: DistanceMetric;
  distance_matrix?: number[][] | null;
  constraints: Constraints;
  objective: Objective;
  solver_options: SolverOptions;
  pickups_deliveries?: PickupDelivery[] | null;
  penalties?: PenaltyNode[] | null;
  resources?: ResourceConstraint | null;
  allow_partial_solution: boolean;
};

export type BuilderFormValues = z.infer<typeof builderFormSchema>;

export type BuilderEditors = {
  locations: string;
  vehicles: string;
  distanceMatrix: string;
  pickupsDeliveries: string;
  penalties: string;
  resources: string;
};

export type EditorKey = keyof BuilderEditors;

export type SubmissionState = {
  status: "idle" | "loading" | "success" | "error";
  message?: string;
  filename?: string;
  operationId?: string;
};

export type BuilderStore = {
  editors: BuilderEditors;
  submission: SubmissionState;
  setEditor: (key: EditorKey, value: string) => void;
  resetEditors: () => BuilderEditors;
  setSubmission: (submission: SubmissionState) => void;
};
