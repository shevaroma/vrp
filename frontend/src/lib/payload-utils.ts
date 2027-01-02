import { editorLabels } from "@/lib/builder-constants";
import { findMistakes, summarize } from "@/lib/problems";

import type { Objective, ObjectiveName } from "@/api/schemas";
import type {
  BuilderFormValues,
  EditorKey,
  Place,
  Problem,
} from "@/types/builder-models";
import type { z } from "zod";

/** Why the request can't be built from the form. */
export class PayloadError extends Error {
  readonly problem: Problem;

  constructor(place: Place | null, problem: string | Omit<Problem, "place">) {
    const details =
      typeof problem === "string"
        ? { message: problem, mistakes: [], hidden: 0 }
        : problem;
    super(summarize({ place, ...details }));
    this.name = "PayloadError";
    this.problem = { place, ...details };
  }
}

/** Validates an editor's JSON and returns it as written; the backend fills in defaults. */
export const parseEditorJSON = <S extends z.ZodType>(
  editor: EditorKey,
  raw: string,
  schema: S,
): z.input<S> => {
  try {
    const value = JSON.parse(raw) as unknown;
    schema.parse(value);
    return value as z.input<S>;
  } catch (error) {
    const found = findMistakes(error, raw);
    throw new PayloadError(editor, {
      message: found.mistakes[0].message,
      ...found,
    });
  }
};

export const parseOptionalJSON = <S extends z.ZodType>(
  editor: EditorKey,
  raw: string,
  schema: S,
): z.input<S> | null => {
  return raw.trim() ? parseEditorJSON(editor, raw, schema) : null;
};

export const parseRequiredJSON = <S extends z.ZodType>(
  editor: EditorKey,
  raw: string,
  schema: S,
): z.input<S> => {
  if (!raw.trim()) {
    throw new PayloadError(editor, {
      message: `${editorLabels[editor]} cannot be empty.`,
      mistakes: [],
      hidden: 0,
      isUnfinished: true,
    });
  }
  return parseEditorJSON(editor, raw, schema);
};

interface ObjectiveContext {
  /** Time windows are sent; the backend requires them for tardiness. */
  timeWindows: boolean;
  /** A resources block is sent; the backend requires it for resource_usage. */
  resources: boolean;
}

export const buildObjective = (
  values: BuilderFormValues,
  context: ObjectiveContext,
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
