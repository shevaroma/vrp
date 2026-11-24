import { z } from "zod";

export const vectorSchema = z.tuple([
  z.number().int().nonnegative(),
  z.number().int().nonnegative(),
]);

export const locationSchema = z
  .object({
    id: z.number().int(),
    x: z.number().nullish(),
    y: z.number().nullish(),
    demand: z.number().int().nonnegative().nullish(),
    service_time: z.number().int().nonnegative().nullish(),
    time_window: vectorSchema.nullish(),
    skills: z.array(z.string()).nullish(),
    allowed_vehicle_ids: z.array(z.number().int()).nullish(),
    is_depot: z.boolean().optional(),
    loading_slots: z.number().int().positive().nullish(),
    loading_time: z.number().int().nonnegative().nullish(),
    unloading_time: z.number().int().nonnegative().nullish(),
  })
  .strict();

export const vehicleSchema = z
  .object({
    id: z.number().int(),
    capacity: z.number().int().nonnegative().nullish(),
    start_index: z.number().int().nullish(),
    end_index: z.number().int().nullish(),
    fixed_cost: z.number().nullish(),
    max_route_distance: z.number().nullish(),
    max_route_time: z.number().nullish(),
    skills: z.array(z.string()).nullish(),
    loading_priority: z.number().int().nullish(),
  })
  .strict();

export const penaltySchema = z
  .object({
    node: z.number().int(),
    penalty: z.number().int().positive(),
  })
  .strict();

export const pickupSchema = z
  .object({
    pickup: z.number().int().nonnegative(),
    delivery: z.number().int().nonnegative(),
  })
  .strict();

export const resourceSchema = z
  .object({
    usage: z.array(z.number().int()),
    capacities: z.array(z.number().int()),
    name: z.string().nullish(),
  })
  .strict();

export const distanceMatrixSchema = z.array(z.array(z.number()));
