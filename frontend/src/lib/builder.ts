import { create } from "zustand";

import {
  zDistanceMatrix,
  zKeepApart,
  zLocations,
  zPenaltyNode,
  zPickupDeliveryPair,
  zResourceConstraint,
  zTimeMatrix,
  zVehicles,
} from "@/api/schemas";
import { cloneEditorDefaults } from "@/lib/builder-defaults";
import {
  buildObjective,
  parseEditorJSON,
  parseOptionalJSON,
  parseRequiredJSON,
  PayloadError,
} from "@/lib/payload-utils";
import { valueAt } from "@/lib/problems";
import { fromKmh } from "@/lib/speed";
import { builderFormSchema, withUsedFields } from "@/schemas/builder-form";

import type { Location, RoutingConfigPayload, Vehicle } from "@/api/schemas";
import type { TimeUnit } from "@/lib/speed";
import type {
  BuilderEditors,
  BuilderFormValues,
  BuilderStore,
  ConstraintAvailability,
  EditorKey,
  FormField,
  Problem,
} from "@/types/builder-models";
import type { z } from "zod";

/** Which constraints the parsed data can support. */
export const constraintAvailability = (
  locations: Location[],
  vehicles: Vehicle[],
): ConstraintAvailability => ({
  capacity: vehicles.some((vehicle) => vehicle.capacity != null),
  timeWindows: locations.some((location) => location.time_window != null),
});

const travelSpeed = (values: BuilderFormValues): number | null => {
  switch (values.distance_metric) {
    case "roads":
      return null; // the roads come with their own travel times
    case "haversine":
      // A loaded speed without a unit is sent as it was.
      return values.time_unit === null
        ? values.speed
        : values.speed_kmh && fromKmh(values.speed_kmh, values.time_unit);
    default:
      return values.speed;
  }
};

/** The unit of the times in a result, or null if only the user knows it. */
export const resultTimeUnit = (
  values: BuilderFormValues,
  payload: RoutingConfigPayload,
): TimeUnit | null => {
  // A time matrix has its own unit.
  const known =
    payload.time_matrix == null &&
    (payload.distance_metric === "roads" ||
      payload.distance_metric === "haversine");
  return known ? values.time_unit : null;
};

/** The elements of the form's numbers, by the name of their field. */
const NUMBER_IDS: Partial<Record<string, FormField>> = {
  distance_scale: "distance_scale",
  speed: "speed",
  speed_kmh: "speed_kmh",
  max_route_distance: "max_route_distance",
  max_route_time: "max_route_time",
  time_limit_seconds: "time_limit",
};

/** Throws on a number that a saved file couldn't hold, or that the backend refuses. */
const checkFields = (values: BuilderFormValues, editors: BuilderEditors) => {
  const used = withUsedFields(values, editors);
  const issue = builderFormSchema.safeParse(used).error?.issues.at(0);
  if (!issue) {
    return;
  }
  throw new PayloadError(NUMBER_IDS[String(issue.path.at(-1))] ?? null, {
    message: issue.message,
    mistakes: [],
    hidden: 0,
    isUnfinished: Number.isNaN(valueAt(used, issue.path)),
  });
};

export const buildPayload = (
  values: BuilderFormValues,
  editors: BuilderEditors,
) => {
  const locations = parseRequiredJSON(
    "locations",
    editors.locations,
    zLocations,
  );
  const vehicles = parseRequiredJSON("vehicles", editors.vehicles, zVehicles);

  const { depot_id } = values;
  if (depot_id !== null && !locations.some(({ id }) => id === depot_id)) {
    throw new PayloadError(
      "depot_id",
      `The depot has the \`id\` ${depot_id.toString()}, but no location does.`,
    );
  }

  let distance_matrix: number[][] | null = null;
  if (values.distance_metric === "matrix") {
    distance_matrix = parseRequiredJSON(
      "distanceMatrix",
      editors.distanceMatrix,
      zDistanceMatrix,
    );
  }

  const pickups_deliveries = parseOptionalJSON(
    "pickupsDeliveries",
    editors.pickupsDeliveries,
    zPickupDeliveryPair.array(),
  );

  const keep_apart = parseOptionalJSON(
    "keepApart",
    editors.keepApart,
    zKeepApart,
  );

  const penalties = parseOptionalJSON(
    "penalties",
    editors.penalties,
    zPenaltyNode.array(),
  );

  const resources = parseOptionalJSON(
    "resources",
    editors.resources,
    zResourceConstraint,
  );

  const time_matrix = parseOptionalJSON(
    "timeMatrix",
    editors.timeMatrix,
    zTimeMatrix,
  );

  const availability = constraintAvailability(locations, vehicles);
  const constraints = {
    capacity: values.constraints.capacity && availability.capacity,
    time_windows: values.constraints.time_windows && availability.timeWindows,
    max_route_distance: values.constraints.max_route_distance,
    max_route_time: values.constraints.max_route_time,
    last_in_first_out:
      values.constraints.last_in_first_out && pickups_deliveries != null,
  };

  checkFields(values, editors);

  const onRoads = values.distance_metric === "roads";
  const onStraightLines = values.distance_metric === "haversine";
  const { speed_kmh, time_unit } = values;
  if (onStraightLines && !time_matrix && !time_unit && speed_kmh) {
    throw new PayloadError(
      "time_unit",
      "Choose the unit of your times, so that the average speed can be used.",
    );
  }

  return {
    name: values.name,
    description: values.description || null,
    locations,
    depot_id,
    vehicles,
    distance_metric: values.distance_metric,
    distance_matrix,
    distance_scale: onRoads ? 1 : values.distance_scale,
    road_options: onRoads ? { travel_by: values.travel_by, time_unit } : null,
    speed: time_matrix ? null : travelSpeed(values),
    // Only where it applies, so that scripts from before this field read other plans.
    ...(onStraightLines && !time_matrix && time_unit ? { time_unit } : {}),
    time_matrix,
    constraints,
    objective: buildObjective(values, {
      timeWindows: constraints.time_windows,
      resources: resources != null,
    }),
    solver_options: {
      first_solution_strategy: values.solver_options.first_solution_strategy,
      local_search_metaheuristic:
        values.solver_options.local_search_metaheuristic,
      // An empty field means the backend default; 0 means no time limit.
      time_limit_seconds: values.solver_options.time_limit_seconds ?? 10,
      log_search: values.solver_options.log_search,
    },
    pickups_deliveries,
    keep_apart,
    penalties,
    resources,
    allow_partial_solution: values.allow_partial_solution,
  } satisfies RoutingConfigPayload;
};

const EDITOR_SCHEMAS: Record<EditorKey, z.ZodType> = {
  locations: zLocations,
  vehicles: zVehicles,
  distanceMatrix: zDistanceMatrix,
  pickupsDeliveries: zPickupDeliveryPair.array(),
  keepApart: zKeepApart,
  penalties: zPenaltyNode.array(),
  resources: zResourceConstraint,
  timeMatrix: zTimeMatrix,
};

/** The mistakes in all editors; `buildPayload` stops at the first. */
export const findEditorProblems = (
  values: BuilderFormValues,
  editors: BuilderEditors,
): Problem[] =>
  (Object.keys(EDITOR_SCHEMAS) as EditorKey[]).flatMap((editor) => {
    const isUsed =
      editor !== "distanceMatrix" || values.distance_metric === "matrix";
    if (!isUsed || !editors[editor].trim()) {
      return [];
    }
    try {
      parseEditorJSON(editor, editors[editor], EDITOR_SCHEMAS[editor]);
      return [];
    } catch (error) {
      return [(error as PayloadError).problem];
    }
  });

export const useBuilderStore = create<BuilderStore>((set) => ({
  editors: cloneEditorDefaults(),
  submission: { status: "idle" },
  solve: { status: "idle" },
  setEditor: (key, value) => {
    set((state) => ({ editors: { ...state.editors, [key]: value } }));
  },
  setSubmission: (submission) => {
    set({ submission });
  },
  setSolve: (solve) => {
    set({ solve });
  },
}));

/** A signal that aborts once `isCurrent` turns false, e.g. after a Reset. */
export const abortWhenReplaced = (isCurrent: () => boolean) => {
  const controller = new AbortController();
  const unsubscribe = useBuilderStore.subscribe(() => {
    if (!isCurrent()) {
      controller.abort();
    }
  });
  return { signal: controller.signal, unsubscribe };
};
