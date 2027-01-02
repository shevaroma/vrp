import { z } from "zod";

import { zRoutingConfig, zSolverOptions } from "@/api/schemas";
import { constraintAvailability } from "@/lib/builder";
import { cloneFormDefaults } from "@/lib/builder-defaults";
import { toEditorText } from "@/lib/editor-text";
import { upgradeConfig } from "@/lib/legacy-positions";
import { findMistakes, listMistakes } from "@/lib/problems";
import { readOldSpeed, toTravelFields } from "@/lib/speed";

import type { RoutingConfigPayload } from "@/api/schemas";
import type { TravelFields } from "@/lib/speed";
import type {
  BuilderEditors,
  BuilderFormValues,
  ConstraintAvailability,
} from "@/types/builder-models";

const weight = z.number().nonnegative().max(Number.MAX_SAFE_INTEGER);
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
      error: "The `matrix` metric needs a `distance_matrix`.",
      path: ["distance_metric"],
    },
  );

const loadTravel = (
  config: z.output<typeof zConfigFile>,
  defaults: BuilderFormValues,
): {
  fields: TravelFields & Partial<BuilderFormValues>;
  note?: string;
} => {
  const { speed_kmh, time_unit } = defaults;
  if (config.distance_metric === "roads") {
    // Without a unit in the file it stays empty, so that the user chooses one.
    const { travel_by = defaults.travel_by, time_unit: unit = null } =
      config.road_options ?? {};
    return { fields: { speed: null, speed_kmh, travel_by, time_unit: unit } };
  }
  const speed = config.speed ?? null;
  if (config.distance_metric !== "haversine") {
    return { fields: { speed, speed_kmh, time_unit } };
  }
  if (config.time_matrix) {
    return { fields: { speed: null, speed_kmh, time_unit } }; // it needs neither
  }
  return speed !== null && config.time_unit == null
    ? readOldSpeed(speed, "file")
    : { fields: toTravelFields(speed, config.time_unit ?? null) };
};

/** What the form does with a file that the user may not expect. */
const findNotes = (
  raw: RoutingConfigPayload,
  config: z.output<typeof zConfigFile>,
  available: ConstraintAvailability,
): string[] => {
  const { constraints, distance_metric, speed, time_matrix } = config;
  const weights = config.objective?.weights ?? {};
  const notes: [boolean, string][] = [
    [
      available.capacity && raw.constraints?.capacity === undefined,
      "The file has vehicle capacities but doesn't turn on `constraints.capacity`, so they don't limit the routes. To use them, turn on “Vehicle capacity” under “Constraints”.",
    ],
    [
      available.timeWindows && raw.constraints?.time_windows === undefined,
      "The file has time windows but doesn't turn on `constraints.time_windows`, so the routes ignore them. To use them, turn on “Time windows” under “Constraints”.",
    ],
    [
      Boolean(weights.tardiness) &&
        !(constraints.time_windows && available.timeWindows),
      "The file has a `tardiness` weight, which needs time windows, so it isn't used yet.",
    ],
    [
      Boolean(weights.resource_usage) && config.resources == null,
      "The file has a `resource_usage` weight, which needs `resources`, so it isn't used yet.",
    ],
    [
      speed != null && (time_matrix != null || distance_metric === "roads"),
      time_matrix != null
        ? "The file has both a `speed` and a `time_matrix`. Only the matrix is used."
        : "The file has a `speed`, but real roads have their own travel times, so it isn't used.",
    ],
  ];
  return notes.filter(([applies]) => applies).map(([, note]) => note);
};

interface LoadedConfig {
  values: BuilderFormValues;
  editors: BuilderEditors;
  /** Full sentences about what the user may not expect. */
  notes: string[];
}

/** Splits a request file into form values and editor contents. Throws a readable error. */
export const parseConfig = (text: string): LoadedConfig => {
  let raw: RoutingConfigPayload;
  let config: z.output<typeof zConfigFile>;
  try {
    raw = upgradeConfig(JSON.parse(text)) as RoutingConfigPayload;
    config = zConfigFile.parse(raw);
  } catch (error) {
    throw new Error(listMistakes(findMistakes(error, text, false)), {
      cause: error,
    });
  }

  const defaults = cloneFormDefaults();
  const available = constraintAvailability(raw.locations, raw.vehicles);
  const weights = config.objective?.weights ?? { distance: 1 };
  const travel = loadTravel(config, defaults);

  return {
    values: {
      name: raw.name ?? defaults.name,
      description: config.description ?? defaults.description,
      depot_id: config.depot_id ?? null,
      travel_by: defaults.travel_by,
      distance_metric: config.distance_metric,
      distance_scale: config.distance_scale,
      ...travel.fields,
      constraints: {
        // Off as in the file, unless the data has nothing to use yet: then it turns on with it.
        capacity: config.constraints.capacity || !available.capacity,
        time_windows: config.constraints.time_windows || !available.timeWindows,
        max_route_distance: config.constraints.max_route_distance ?? null,
        max_route_time: config.constraints.max_route_time ?? null,
        last_in_first_out: config.constraints.last_in_first_out,
      },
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
      keepApart: toEditorText(raw.keep_apart),
      penalties: toEditorText(raw.penalties),
      resources: toEditorText(raw.resources),
      timeMatrix: toEditorText(raw.time_matrix),
    },
    notes: [
      ...findNotes(raw, config, available),
      ...(travel.note ? [travel.note] : []),
    ],
  };
};
