import { create } from "zustand";

import { cloneEditorDefaults } from "@/lib/builder-defaults";
import {
  buildObjective,
  parseOptionalJSON,
  parseRequiredArray,
} from "@/lib/payload-utils";
import {
  distanceMatrixSchema,
  locationSchema,
  penaltySchema,
  pickupSchema,
  resourceSchema,
  vehicleSchema,
} from "@/schemas/payload";
import type {
  BuilderEditors,
  BuilderFormValues,
  BuilderStore,
  Location,
  PenaltyNode,
  PickupDelivery,
  ResourceConstraint,
  RoutingConfigPayload,
  Vehicle,
} from "@/types/builder";

export const buildPayload = (
  values: BuilderFormValues,
  editors: BuilderEditors
): RoutingConfigPayload => {
  const locations = parseRequiredArray<Location>(
    "locations",
    editors.locations,
    locationSchema
  );
  const vehicles = parseRequiredArray<Vehicle>(
    "vehicles",
    editors.vehicles,
    vehicleSchema
  );

  const distance_matrix =
    values.distance_metric === "matrix"
      ? (() => {
          const trimmed = editors.distanceMatrix.trim();
          if (!trimmed) {
            throw new Error("distance matrix cannot be empty");
          }
          try {
            return distanceMatrixSchema.parse(JSON.parse(trimmed));
          } catch (error) {
            throw new Error(
              `Invalid distance matrix JSON: ${(error as Error).message}`
            );
          }
        })()
      : null;

  const pickups_deliveries = parseOptionalJSON<PickupDelivery[]>(
    "pickup & delivery pairs",
    editors.pickupsDeliveries,
    pickupSchema.array()
  );

  const penalties = parseOptionalJSON<PenaltyNode[]>(
    "penalties",
    editors.penalties,
    penaltySchema.array()
  );
  const resources = parseOptionalJSON<ResourceConstraint>(
    "resources",
    editors.resources,
    resourceSchema
  );

  return {
    name: values.name,
    description: values.description || null,
    locations,
    depot_index: values.depot_index,
    vehicles,
    distance_metric: values.distance_metric,
    distance_matrix,
    constraints: {
      capacity: values.constraints.capacity,
      time_windows: values.constraints.time_windows,
      allow_split_deliveries: values.constraints.allow_split_deliveries,
      max_route_distance: values.constraints.max_route_distance,
      max_route_time: values.constraints.max_route_time,
    },
    objective: buildObjective(values),
    solver_options: {
      first_solution_strategy: values.solver_options.first_solution_strategy,
      time_limit_seconds: values.solver_options.time_limit_seconds ?? null,
      log_search: values.solver_options.log_search,
    },
    pickups_deliveries,
    penalties,
    resources,
    allow_partial_solution: values.allow_partial_solution,
  };
};

export const useBuilderStore = create<BuilderStore>((set) => ({
  editors: cloneEditorDefaults(),
  submission: { status: "idle" },
  setEditor: (key, value) =>
    set((state) => ({ editors: { ...state.editors, [key]: value } })),
  resetEditors: () => {
    const cloned = cloneEditorDefaults();
    set({ editors: cloned });
    return cloned;
  },
  setSubmission: (submission) => set({ submission }),
}));
