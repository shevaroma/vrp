import type { EditorKey } from "@/types/builder";

export type DataEditorProps = {
  label?: string;
  description?: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  error?: string;
  structureExample?: string;
};

export type StructuredListProps = {
  value: string;
  onChange: (value: string) => void;
  error?: string;
};

export type PairRow = { pickup: string; delivery: string };
export type PenaltyRow = { node: string; penalty: string };

export type ResourceFormState = {
  enabled: boolean;
  name: string;
  usageInput: string;
  capacitiesInput: string;
};

export type EditorErrorMap = Partial<Record<EditorKey, string>>;

export type SummaryMetric = {
  label: string;
  value: number | string;
};

export type FieldErrorProps = {
  message?: string;
};

export type WeightSliderProps = {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  description?: string;
  onChange: (next: number) => void;
};

export type ResourceFieldErrors = {
  usage?: string;
  capacities?: string;
};
