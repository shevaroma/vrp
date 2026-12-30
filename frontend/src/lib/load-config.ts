import { z } from "zod";

import { zRoutingConfig, zSolverOptions } from "@/api/schemas";
import { constraintAvailability } from "@/lib/builder";
import { cloneFormDefaults } from "@/lib/builder-defaults";
import { describeJsonError } from "@/lib/payload-utils";

import type { RoutingConfigPayload } from "@/api/schemas";
import type { BuilderEditors, BuilderFormValues } from "@/types/builder-models";

const weight = z.number().nonnegative();
const wholeWeight = z.int().nonnegative();

/** Search option names in any case, as the backend accepts them. */
const anyCase = <S extends z.ZodType>(option: S) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim().toUpperCase() : value),
    option,
  );

/** A request file: the backend's schema plus the rules the form relies on. */
const zConfigFile = zRoutingConfig
  .extend({
    objective: z
      .strictObject({
        weights: z
          .strictObject({
            distance: weight,
            vehicles_used: wholeWeight,
            fixed_costs: weight,
            total_time: wholeWeight,
            tardiness: wholeWeight,
            resource_usage: wholeWeight,
            minimize_max_route: wholeWeight,
          })
          .partial()
          .nullish(),
      })
      .optional(),
    solver_options: zSolverOptions
      .extend({
        first_solution_strategy: anyCase(
          zSolverOptions.shape.first_solution_strategy,
        ),
        local_search_metaheuristic: anyCase(
          zSolverOptions.shape.local_search_metaheuristic,
        ),
      })
      .prefault({}),
  })
  .refine(
    (config) =>
      config.distance_metric !== "matrix" || config.distance_matrix != null,
    {
      error: "The matrix metric needs a distance_matrix",
      path: ["distance_metric"],
    },
  );

// JSON strings hold no raw line breaks, so only the indentation is matched.
const inline = (value: unknown): string =>
  JSON.stringify(value, null, 1).replace(
    /([[{])\n\s*|\n\s*([\]}])|\n\s*/g,
    (_, open?: string, close?: string) => open ?? close ?? " ",
  );

/** JSON with one entry per line, or nothing for a missing value. */
const toEditorText = (value: object | null | undefined): string => {
  if (value == null) {
    return "";
  }
  const isArray = Array.isArray(value);
  const lines = isArray
    ? value.map(inline)
    : Object.entries(value).map(
        ([key, entry]) => `${JSON.stringify(key)}: ${inline(entry)}`,
      );
  const body = lines.map((line) => `  ${line}`).join(",\n");
  return isArray ? `[\n${body}\n]` : `{\n${body}\n}`;
};

/** Splits a request file into form values and editor contents. Throws a readable error. */
export const parseConfig = (
  text: string,
): { values: BuilderFormValues; editors: BuilderEditors } => {
  let raw: RoutingConfigPayload;
  let config: z.output<typeof zConfigFile>;
  try {
    raw = JSON.parse(text) as RoutingConfigPayload;
    config = zConfigFile.parse(raw);
  } catch (error) {
    throw new Error(describeJsonError(error, text).trim(), { cause: error });
  }

  const defaults = cloneFormDefaults();
  const available = constraintAvailability(raw.locations, raw.vehicles);
  const weights = config.objective?.weights ?? { distance: 1 };

  return {
    values: {
      name: raw.name ?? defaults.name,
      description: config.description ?? defaults.description,
      depot_id: config.depot_id ?? null,
      distance_metric: config.distance_metric,
      distance_scale: config.distance_scale,
      speed: config.speed ?? null,
      constraints: raw.constraints
        ? {
            // Off only because the data lacked it: keep the preference on.
            capacity: config.constraints.capacity || !available.capacity,
            time_windows:
              config.constraints.time_windows || !available.timeWindows,
            max_route_distance: config.constraints.max_route_distance ?? null,
            max_route_time: config.constraints.max_route_time ?? null,
          }
        : defaults.constraints,
      solver_options: config.solver_options,
      allow_partial_solution: config.allow_partial_solution,
      objective_distance_weight: weights.distance ?? 0,
      objective_vehicles_weight: weights.vehicles_used ?? 0,
      objective_fixed_costs_weight: weights.fixed_costs ?? 0,
      objective_total_time_weight: weights.total_time ?? 0,
      objective_tardiness_weight: weights.tardiness ?? 0,
      objective_resource_usage_weight: weights.resource_usage ?? 0,
      objective_max_route_weight: weights.minimize_max_route ?? 0,
    },
    editors: {
      locations: toEditorText(raw.locations),
      vehicles: toEditorText(raw.vehicles),
      distanceMatrix: toEditorText(raw.distance_matrix),
      pickupsDeliveries: toEditorText(raw.pickups_deliveries),
      penalties: toEditorText(raw.penalties),
      resources: toEditorText(raw.resources),
      timeMatrix: toEditorText(raw.time_matrix),
    },
  };
};
