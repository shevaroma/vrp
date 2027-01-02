import { z } from "zod";

import {
  zDistanceMetric,
  zFirstSolutionStrategy,
  zLocalSearchMetaheuristic,
  zTravelBy,
} from "@/api/schemas";
import { SELF_STOPPING_METAHEURISTICS } from "@/lib/builder-constants";
import { TIME_UNIT_OPTIONS } from "@/lib/speed";

import type { BuilderEditors, BuilderFormValues } from "@/types/builder-models";

// Empty or unparsable number inputs are NaN; replace zod's "received NaN" message.
const number = (label: string) =>
  z.number({ error: `${label} needs a number.` });
const positive = (label: string) =>
  number(label)
    .positive(`${label} must be greater than 0.`)
    .max(Number.MAX_SAFE_INTEGER, `${label} is too large.`);
const numberOrNull = (label: string) =>
  number(label).nonnegative(`${label} cannot be negative.`).nullable();
const wholeNumber = (label: string) =>
  number(label)
    .int(`${label} must be a whole number.`)
    .nonnegative(`${label} cannot be negative.`);

// Sliders can't go wrong, but the address of a shared plan can.
const weight = number("Every goal")
  .nonnegative("The weight of a goal cannot be negative.")
  .max(Number.MAX_SAFE_INTEGER, "The weight of a goal is too large.");
const wholeWeight = weight.int("This goal needs a whole number as its weight.");

const formFields = z.object({
  name: z.string(),
  description: z.string().default(""),
  depot_id: z.number().int().nullable(),
  distance_metric: zDistanceMetric,
  distance_scale: positive("Distance scale"),
  speed: positive("Travel speed").nullable(),
  // Used instead of `speed` with real coordinates, once `time_unit` is known.
  speed_kmh: positive("Average speed").nullable(),
  time_unit: z.enum(TIME_UNIT_OPTIONS).nullable(),
  travel_by: zTravelBy,
  constraints: z.object({
    capacity: z.boolean(),
    time_windows: z.boolean(),
    max_route_distance: numberOrNull("Max route distance"),
    max_route_time: wholeNumber("Max route time").nullable(),
    last_in_first_out: z.boolean(),
  }),
  solver_options: z
    .object({
      first_solution_strategy: zFirstSolutionStrategy,
      local_search_metaheuristic: zLocalSearchMetaheuristic,
      time_limit_seconds: wholeNumber("Search time")
        .max(3600, "Search time can be at most 3600 seconds.")
        .nullable(),
      log_search: z.boolean(),
    })
    .refine(
      (options) =>
        options.time_limit_seconds !== 0 ||
        SELF_STOPPING_METAHEURISTICS.includes(
          options.local_search_metaheuristic,
        ),
      {
        error: "This metaheuristic never stops on its own. Set a search time.",
        path: ["time_limit_seconds"],
      },
    ),
  allow_partial_solution: z.boolean(),
  objective_distance_weight: weight,
  objective_fixed_costs_weight: weight,
  // The backend turns these into integer OR-Tools coefficients.
  objective_vehicles_weight: wholeWeight,
  objective_total_time_weight: wholeWeight,
  objective_tardiness_weight: wholeWeight,
  objective_resource_usage_weight: wholeWeight,
  objective_max_route_weight: wholeWeight,
});

/** Fields that the form hides for a metric; the request doesn't use them. */
const HIDDEN_FIELDS = {
  euclidean: { speed_kmh: null },
  haversine: { speed: null },
  roads: { distance_scale: 1, speed: null, speed_kmh: null },
  matrix: { speed_kmh: null },
} as const;

/** A travel time matrix replaces the speed and disables its field, so it isn't checked. */
export const withUsedFields = (
  values: BuilderFormValues,
  editors: BuilderEditors,
): BuilderFormValues =>
  editors.timeMatrix.trim()
    ? { ...values, speed: null, speed_kmh: null }
    : values;

// A mistake in a hidden field couldn't be seen or fixed, so it isn't checked.
export const builderFormSchema = z.preprocess(
  (values: z.input<typeof formFields>) => ({
    ...values,
    ...HIDDEN_FIELDS[values.distance_metric],
    // Without a unit, a loaded speed stays as it is and is still used.
    ...(values.distance_metric === "haversine" && values.time_unit === null
      ? { speed: values.speed }
      : {}),
  }),
  formFields,
);
