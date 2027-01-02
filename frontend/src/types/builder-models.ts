import type { RoutingConfigPayload, SolveResult } from "@/api/schemas";
import type { TimeUnit } from "@/lib/speed";
import type { builderFormSchema } from "@/schemas/builder-form";
import type { z } from "zod";

export type BuilderFormValues = z.infer<typeof builderFormSchema>;

export interface BuilderEditors {
  locations: string;
  vehicles: string;
  distanceMatrix: string;
  pickupsDeliveries: string;
  keepApart: string;
  penalties: string;
  resources: string;
  timeMatrix: string;
}

export type EditorKey = keyof BuilderEditors;

export type FinishedSubmission =
  | { status: "success"; message: string }
  | { status: "error"; message: string; operationId?: string };

/** The last script download. */
export type SubmissionState =
  | { status: "idle" }
  | { status: "loading" }
  | FinishedSubmission;

/** The last in-app solve; `payload` and `json` are the request that was solved. */
export type SolveState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string; operationId?: string }
  | {
      status: "done";
      result: SolveResult;
      payload: RoutingConfigPayload;
      /** The unit of the result's times, if known. */
      timeUnit: TimeUnit | null;
      json: string;
      operationId?: string;
    };

export interface BuilderStore {
  editors: BuilderEditors;
  submission: SubmissionState;
  solve: SolveState;
  setEditor: (key: EditorKey, value: string) => void;
  setSubmission: (submission: SubmissionState) => void;
  setSolve: (solve: SolveState) => void;
}

/** Ids of the form's fields that can have a mistake. */
export type FormField =
  | "depot_id"
  | "distance_metric"
  | "distance_scale"
  | "speed"
  | "speed_kmh"
  | "time_unit"
  | "max_route_distance"
  | "max_route_time"
  | "time_limit";

/** Where a mistake can be fixed; also the id of its element. */
export type Place = EditorKey | FormField;

/** A mistake in the text of an editor, from `start` to `end`. */
export interface Mistake {
  message: string;
  line: number;
  start: number;
  end: number;
}

/** What keeps the request from being sent. Messages mark `code` with backticks. */
export interface Problem {
  place: Place | null;
  message: string;
  /** Where it is in the editor; empty outside of editors. */
  mistakes: Mistake[];
  /** How many more mistakes there are. */
  hidden: number;
  /** Something is only missing so far. */
  isUnfinished?: boolean;
}

export interface ConstraintAvailability {
  capacity: boolean;
  timeWindows: boolean;
}
