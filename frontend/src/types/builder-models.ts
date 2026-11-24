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
