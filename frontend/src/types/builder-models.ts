import type { RoutingConfigPayload, SolveResult } from "@/api/schemas";
import type { builderFormSchema } from "@/schemas/builder-form";
import type { z } from "zod";

export type BuilderFormValues = z.infer<typeof builderFormSchema>;

export interface BuilderEditors {
  locations: string;
  vehicles: string;
  distanceMatrix: string;
  pickupsDeliveries: string;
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
      json: string;
      operationId?: string;
    };

export interface BuilderStore {
  editors: BuilderEditors;
  submission: SubmissionState;
  solve: SolveState;
  setEditor: (key: EditorKey, value: string) => void;
  resetEditors: () => void;
  setSubmission: (submission: SubmissionState) => void;
  setSolve: (solve: SolveState) => void;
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
