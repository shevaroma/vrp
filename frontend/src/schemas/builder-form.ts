import { z } from "zod";

import {
  zDistanceMetric,
  zFirstSolutionStrategy,
  zLocalSearchMetaheuristic,
  zTravelBy,
} from "@/api/schemas";
import { SELF_STOPPING_METAHEURISTICS } from "@/lib/builder-constants";
import { TIME_UNIT_OPTIONS } from "@/lib/speed";

// Empty or unparsable number inputs are NaN; replace zod's "received NaN" message.
const number = z.number({ error: "Enter a number." });
const numberOrNull = number.nonnegative("Must be 0 or more.").nullable();
const intOrNull = number
  .int("Must be a whole number.")
  .nonnegative("Must be 0 or more.")
  .nullable();

const formFields = z.object({
  name: z.string(),
  description: z.string().default(""),
  depot_id: z.number().int().nullable(),
  distance_metric: zDistanceMetric,
  distance_scale: number.positive("Distance scale must be greater than 0."),
  speed: number.positive("Speed must be greater than 0.").nullable(),
  // Used instead of `speed` with real coordinates.
  speed_kmh: number.positive("Speed must be greater than 0.").nullable(),
  time_unit: z.enum(TIME_UNIT_OPTIONS).nullable(),
  travel_by: zTravelBy,
  constraints: z.object({
    capacity: z.boolean(),
    time_windows: z.boolean(),
    max_route_distance: numberOrNull,
    max_route_time: intOrNull,
    last_in_first_out: z.boolean(),
  }),
  solver_options: z
    .object({
      first_solution_strategy: zFirstSolutionStrategy,
      local_search_metaheuristic: zLocalSearchMetaheuristic,
      time_limit_seconds: intOrNull.refine(
        (value) => value === null || value <= 3600,
        "Search time can be at most 3600 seconds.",
      ),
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
  objective_distance_weight: z.number().min(0),
  objective_fixed_costs_weight: z.number().min(0),
  // The backend turns these into integer OR-Tools coefficients.
  objective_vehicles_weight: z.number().int().min(0),
  objective_total_time_weight: z.number().int().min(0),
  objective_tardiness_weight: z.number().int().min(0),
  objective_resource_usage_weight: z.number().int().min(0),
  objective_max_route_weight: z.number().int().min(0),
});

/** Fields that the form hides for a metric; the request doesn't use them. */
const HIDDEN_FIELDS = {
  euclidean: { speed_kmh: null },
  haversine: { speed: null },
  roads: { distance_scale: 1, speed: null, speed_kmh: null },
  matrix: { speed_kmh: null },
} as const;

// A mistake in a hidden field couldn't be seen or fixed, so it isn't checked.
export const builderFormSchema = z.preprocess(
  (values: z.input<typeof formFields>) => ({
    ...values,
    ...HIDDEN_FIELDS[values.distance_metric],
  }),
  formFields,
);
