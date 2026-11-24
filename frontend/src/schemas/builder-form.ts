import { z } from "zod";

const numberOrNull = z.number().nonnegative().nullable();

export const builderFormSchema = z.object({
  name: z.string().min(1, "A scenario name is required"),
  description: z.string().default(""),
  depot_index: z.number().int().min(0),
  distance_metric: z.union([z.literal("euclidean"), z.literal("matrix")]),
  distance_scale: z.number().positive("Distance scale must be greater than 0"),
  constraints: z.object({
    capacity: z.boolean(),
    time_windows: z.boolean(),
    max_route_distance: numberOrNull,
    max_route_time: numberOrNull,
  }),
  solver_options: z.object({
    first_solution_strategy: z.string().min(1, "Pick a search strategy"),
    time_limit_seconds: numberOrNull,
    log_search: z.boolean(),
  }),
  allow_partial_solution: z.boolean(),
  objective_primary: z.string().min(1),
  objective_distance_weight: z.number().min(0),
  objective_vehicles_weight: z.number().min(0),
  objective_fixed_costs_weight: z.number().min(0),
});
