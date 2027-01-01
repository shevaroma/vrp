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

export type EditorErrorMap = Partial<Record<EditorKey, string>>;

export interface ConstraintAvailability {
  capacity: boolean;
  timeWindows: boolean;
}
