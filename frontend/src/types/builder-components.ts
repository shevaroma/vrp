import type { EditorKey } from "@/types/builder";

export interface DataEditorProps {
  label?: string;
  description?: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  error?: string;
  structureExample?: string;
}

export interface StructuredListProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

export interface PairRow {
  pickup: string;
  delivery: string;
}
export interface PenaltyRow {
  node: string;
  penalty: string;
}

export interface ResourceFormState {
  enabled: boolean;
  name: string;
  usageInput: string;
  capacitiesInput: string;
}

export type EditorErrorMap = Partial<Record<EditorKey, string>>;

export interface SummaryMetric {
  label: string;
  value: number | string;
}

export interface FieldErrorProps {
  message?: string;
}

export interface WeightSliderProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  description?: string;
  onChange: (next: number) => void;
}

export interface ResourceFieldErrors {
  usage?: string;
  capacities?: string;
}
