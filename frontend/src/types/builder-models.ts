import type { builderFormSchema } from "@/schemas/builder-form";
import type { z } from "zod";

export type DistanceMetric = "euclidean" | "matrix";

export interface Constraints {
  capacity: boolean;
  time_windows: boolean;
  max_route_distance: number | null;
  max_route_time: number | null;
}

export interface Vehicle {
  id: number;
  capacity?: number | null;
  start_index?: number | null;
  end_index?: number | null;
  fixed_cost?: number | null;
  max_route_distance?: number | null;
  max_route_time?: number | null;
  skills?: string[] | null;
  loading_priority?: number | null;
}

export interface Location {
  id: number;
  x?: number | null;
  y?: number | null;
  demand?: number | null;
  service_time?: number | null;
  time_window?: [number, number] | null;
  skills?: string[] | null;
  allowed_vehicle_ids?: number[] | null;
  is_depot?: boolean;
  loading_slots?: number | null;
  loading_time?: number | null;
  unloading_time?: number | null;
}

export interface PickupDelivery {
  pickup: number;
  delivery: number;
}

export interface PenaltyNode {
  node: number;
  penalty: number;
}

export interface ResourceConstraint {
  usage: number[];
  capacities: number[];
  name?: string | null;
}

export interface SolverOptions {
  first_solution_strategy: string;
  time_limit_seconds: number | null;
  log_search: boolean;
}

export interface Objective {
  primary: string | null;
  weights: Record<string, number>;
}

export interface RoutingConfigPayload {
  name: string;
  description?: string | null;
  locations: Location[];
  depot_index: number;
  vehicles: Vehicle[];
  distance_metric: DistanceMetric;
  distance_matrix?: number[][] | null;
  distance_scale: number;
  constraints: Constraints;
  objective: Objective;
  solver_options: SolverOptions;
  pickups_deliveries?: PickupDelivery[] | null;
  penalties?: PenaltyNode[] | null;
  resources?: ResourceConstraint | null;
  allow_partial_solution: boolean;
}

export type BuilderFormValues = z.infer<typeof builderFormSchema>;

export interface BuilderEditors {
  locations: string;
  vehicles: string;
  distanceMatrix: string;
  pickupsDeliveries: string;
  penalties: string;
  resources: string;
}

export type EditorKey = keyof BuilderEditors;

export interface SubmissionState {
  status: "idle" | "loading" | "success" | "error";
  message?: string;
  filename?: string;
  operationId?: string;
}

export interface BuilderStore {
  editors: BuilderEditors;
  submission: SubmissionState;
  setEditor: (key: EditorKey, value: string) => void;
  resetEditors: () => BuilderEditors;
  setSubmission: (submission: SubmissionState) => void;
}

export type EditorErrorMap = Partial<Record<EditorKey, string>>;

export interface ConstraintAvailability {
  capacity: boolean;
  timeWindows: boolean;
}

export interface SummaryMetric {
  label: string;
  value: number | string;
}
