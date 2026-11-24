import { z } from "zod";

import { editorLabels } from "@/lib/builder-constants";

import type { Objective, ObjectiveName } from "@/api/schemas";
import type { BuilderFormValues, EditorKey } from "@/types/builder-models";

/** A payload problem tied to the data editor that caused it. */
export class PayloadError extends Error {
  constructor(
    readonly editor: EditorKey,
    message: string,
  ) {
    super(message);
    this.name = "PayloadError";
  }
}

const describe = (error: unknown): string => {
  if (error instanceof z.ZodError) {
    return z.prettifyError(error);
  }
  return (error as Error).message;
};

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Validates an editor's JSON against its schema and returns the JSON as written:
 * the backend fills in its own defaults, so the request stays what the user typed.
 */
export const parseEditorJSON = <S extends z.ZodType>(
  editor: EditorKey,
  raw: string,
  schema: S,
  label: string = editorLabels[editor],
): z.input<S> => {
  try {
    const value = JSON.parse(raw) as unknown;
    schema.parse(value);
    return value as z.input<S>;
  } catch (error) {
    throw new PayloadError(editor, `Invalid ${label} JSON: ${describe(error)}`);
  }
};

export const parseOptionalJSON = <S extends z.ZodType>(
  editor: EditorKey,
  raw: string,
  schema: S,
): z.input<S> | null => {
  const trimmed = raw.trim();
  return trimmed ? parseEditorJSON(editor, trimmed, schema) : null;
};

export const parseRequiredArray = <S extends z.ZodType>(
  editor: EditorKey,
  raw: string,
  schema: S,
): z.input<S>[] => {
  const label = capitalize(editorLabels[editor]);
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new PayloadError(editor, `${label} cannot be empty`);
  }
  return parseEditorJSON(editor, trimmed, schema.array(), label);
};

interface ObjectiveContext {
  /** Time windows are sent; the backend requires them for tardiness. */
  timeWindows: boolean;
  /** A resources block is sent; the backend requires it for resource_usage. */
  resources: boolean;
}

export const buildObjective = (
  values: BuilderFormValues,
  context: ObjectiveContext = { timeWindows: true, resources: true },
): Objective => {
  const candidates: [ObjectiveName, number, boolean][] = [
    ["distance", values.objective_distance_weight, true],
    ["vehicles_used", values.objective_vehicles_weight, true],
    ["fixed_costs", values.objective_fixed_costs_weight, true],
    ["total_time", values.objective_total_time_weight, true],
    ["tardiness", values.objective_tardiness_weight, context.timeWindows],
    [
      "resource_usage",
      values.objective_resource_usage_weight,
      context.resources,
    ],
    ["minimize_max_route", values.objective_max_route_weight, true],
  ];
  const weights: Record<string, number> = {};
  for (const [name, weight, applicable] of candidates) {
    if (applicable && weight > 0) {
      weights[name] = weight;
    }
  }
  if (Object.keys(weights).length === 0) {
    weights.distance = 1;
  }
  return { weights };
};
