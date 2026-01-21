import type { BuilderFormValues, Objective } from "@/types/builder-models";
import type { z } from "zod";

export const parseOptionalJSON = <S extends z.ZodType>(
  label: string,
  raw: string,
  schema: S,
): z.infer<S> | null => {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    return schema.parse(JSON.parse(trimmed));
  } catch (error) {
    throw new Error(`Invalid ${label} JSON: ${(error as Error).message}`);
  }
};

export const parseRequiredArray = <T>(
  label: string,
  raw: string,
  schema: z.ZodType,
): T[] => {
  const trimmed = raw.trim();
  const capitalizedLabel = label.charAt(0).toUpperCase() + label.slice(1);
  if (!trimmed) {
    throw new Error(`${capitalizedLabel} cannot be empty`);
  }
  try {
    return schema.array().parse(JSON.parse(trimmed)) as T[];
  } catch (error) {
    throw new Error(
      `Invalid ${capitalizedLabel} JSON: ${(error as Error).message}`,
    );
  }
};

export const buildObjective = (values: BuilderFormValues): Objective => {
  const weights: Record<string, number> = {};
  if (values.objective_distance_weight > 0) {
    weights.distance = values.objective_distance_weight;
  }
  if (values.objective_vehicles_weight > 0) {
    weights.vehicles_used = values.objective_vehicles_weight;
  }
  if (values.objective_fixed_costs_weight > 0) {
    weights.fixed_costs = values.objective_fixed_costs_weight;
  }
  if (Object.keys(weights).length === 0) {
    weights.distance = 1;
  }
  const primary =
    values.objective_primary in weights
      ? values.objective_primary
      : (Object.keys(weights)[0] ?? "distance");
  return { primary, weights };
};
