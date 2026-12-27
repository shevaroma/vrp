import { z } from "zod";

import { editorLabels } from "@/lib/builder-constants";
import { lineAtPath } from "@/lib/json-line";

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

const MAX_LISTED_ISSUES = 5;

/** What is wrong with `raw`: the parser's message, or one line per schema issue. */
export const describeJsonError = (error: unknown, raw: string): string => {
  if (!(error instanceof z.ZodError)) {
    return ` ${(error as Error).message}`;
  }
  const lines = error.issues.slice(0, MAX_LISTED_ISSUES).map((issue) => {
    const path =
      issue.code === "unrecognized_keys"
        ? [...issue.path, issue.keys[0]]
        : issue.path;
    const place = path.length > 0 ? `, ${z.core.toDotPath(path)}` : "";
    return `Line ${lineAtPath(raw, path).toString()}${place}: ${issue.message}`;
  });
  const hidden = error.issues.length - lines.length;
  if (hidden > 0) {
    lines.push(`…and ${hidden.toString()} more`);
  }
  return `\n${lines.join("\n")}`;
};

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** Validates an editor's JSON and returns it as written; the backend fills in defaults. */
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
    throw new PayloadError(
      editor,
      `Invalid ${label} JSON:${describeJsonError(error, raw)}`,
    );
  }
};

export const parseOptionalJSON = <S extends z.ZodType>(
  editor: EditorKey,
  raw: string,
  schema: S,
): z.input<S> | null => {
  return raw.trim() ? parseEditorJSON(editor, raw, schema) : null;
};

export const parseRequiredArray = <S extends z.ZodType>(
  editor: EditorKey,
  raw: string,
  schema: S,
): z.input<S>[] => {
  const label = capitalize(editorLabels[editor]);
  if (!raw.trim()) {
    throw new PayloadError(editor, `${label} cannot be empty`);
  }
  return parseEditorJSON(editor, raw, schema.array(), label);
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
