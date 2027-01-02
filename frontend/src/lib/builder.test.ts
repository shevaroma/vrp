import { beforeEach, describe, expect, it } from "vitest";

import {
  zDistanceMatrix,
  zKeepApart,
  zLocation,
  zPenaltyNode,
  zPickupDeliveryPair,
  zResourceConstraint,
  zTimeMatrix,
  zVehicle,
} from "@/api/schemas";
import {
  buildPayload,
  constraintAvailability,
  resultTimeUnit,
  useBuilderStore,
} from "@/lib/builder";
import { DATA_PLACEHOLDERS } from "@/lib/builder-constants";
import { cloneEditorDefaults, cloneFormDefaults } from "@/lib/builder-defaults";
import { builderFormSchema } from "@/schemas/builder-form";

import type { BuilderEditors, BuilderFormValues } from "@/types/builder-models";

const LOCATIONS = JSON.stringify([
  { id: 0, x: 0, y: 0 },
  { id: 1, x: 10, y: 0, demand: 4, time_window: [0, 100] },
]);
const VEHICLES = JSON.stringify([{ id: 1, capacity: 10 }]);

const values = (
  overrides: Partial<BuilderFormValues> = {},
): BuilderFormValues => ({
  ...cloneFormDefaults(),
  name: "Test run",
  ...overrides,
});

const editors = (overrides: Partial<BuilderEditors> = {}): BuilderEditors => ({
  ...cloneEditorDefaults(),
  locations: LOCATIONS,
  vehicles: VEHICLES,
  ...overrides,
});

describe("buildPayload", () => {
  it("builds the request body the backend expects", () => {
    const payload = buildPayload(
      values({ distance_scale: 1000, description: "" }),
      editors(),
    );

    expect(payload).toMatchObject({
      name: "Test run",
      description: null,
      depot_id: null,
      distance_metric: "euclidean",
      distance_matrix: null,
      distance_scale: 1000,
      pickups_deliveries: null,
      keep_apart: null,
      penalties: null,
      resources: null,
      allow_partial_solution: false,
      objective: { weights: { distance: 1 } },
    });
    expect(payload.locations).toHaveLength(2);
    expect(payload.vehicles).toEqual([{ id: 1, capacity: 10 }]);
    expect(payload.constraints).not.toHaveProperty("allow_split_deliveries");
  });

  it("parses optional editors when filled in", () => {
    const payload = buildPayload(
      values(),
      editors({
        pickupsDeliveries: '[{"pickup_id": 1, "delivery_id": 0}]',
        keepApart: '[["food", "paint"]]',
        resources: '{"usage": [0, 1], "capacities": [5]}',
      }),
    );

    expect(payload.pickups_deliveries).toEqual([
      { pickup_id: 1, delivery_id: 0 },
    ]);
    expect(payload.keep_apart).toEqual([["food", "paint"]]);
    expect(payload.resources).toEqual({ usage: [0, 1], capacities: [5] });
  });

  it("asks for last in, first out only with pairs", () => {
    const form = values();
    form.constraints.last_in_first_out = true;
    const pairs = { pickupsDeliveries: '[{"pickup_id": 1, "delivery_id": 0}]' };

    const rule = (data: Partial<BuilderEditors>) =>
      buildPayload(form, editors(data)).constraints.last_in_first_out;
    expect(rule(pairs)).toBe(true);
    expect(rule({})).toBe(false);
  });

  it("requires the depot to be one of the locations", () => {
    expect(buildPayload(values({ depot_id: 1 }), editors()).depot_id).toBe(1);
    expect(() => buildPayload(values({ depot_id: 5 }), editors())).toThrow(
      "The depot has the `id` 5, but no location does.",
    );
  });

  it("requires a distance matrix in matrix mode", () => {
    expect(() =>
      buildPayload(values({ distance_metric: "matrix" }), editors()),
    ).toThrow("Distance matrix cannot be empty.");

    const payload = buildPayload(
      values({ distance_metric: "matrix" }),
      editors({ distanceMatrix: "[[0, 5], [5, 0]]" }),
    );
    expect(payload.distance_matrix).toEqual([
      [0, 5],
      [5, 0],
    ]);
  });

  it("ignores the matrix editor in euclidean mode", () => {
    const payload = buildPayload(values(), editors({ distanceMatrix: "[[" }));
    expect(payload.distance_matrix).toBeNull();
  });

  it.each([
    ["fractional", 1.5, "`demand` must be a whole number, not `1.5`."],
    ["negative", -1, "`demand` cannot be negative, got `-1`."],
    ["string", '"5"', '`demand` must be a number, not `"5"`.'],
  ])("rejects a %s demand", (_label, demand, message) => {
    const locations = `[{"id": 0, "x": 0, "y": 0, "demand": ${String(demand)}}]`;
    expect(() => buildPayload(values(), editors({ locations }))).toThrow(
      `Locations, line 1: ${message}`,
    );
  });

  it("reports which editor is missing", () => {
    expect(() => buildPayload(values(), editors({ vehicles: " " }))).toThrow(
      "Vehicles cannot be empty.",
    );
  });
});

describe("travel model", () => {
  it("sends speed when no time matrix is given", () => {
    const payload = buildPayload(values({ speed: 2.5 }), editors());
    expect(payload).toMatchObject({ speed: 2.5, time_matrix: null });
  });

  it("converts km/h for real coordinates", () => {
    const speedOf = (overrides: Partial<BuilderFormValues>) =>
      buildPayload(
        values({ distance_metric: "haversine", speed: 2.5, ...overrides }),
        editors(),
      ).speed;
    expect(speedOf({})).toBeCloseTo(583.33, 2); // 35 km/h in meters per minute
    expect(speedOf({ speed_kmh: 36, time_unit: "seconds" })).toBe(10);
    expect(speedOf({ speed_kmh: null })).toBeNull();
  });

  it("says which unit the times are in only where that is known", () => {
    const payloadOf = (
      overrides: Partial<BuilderFormValues>,
      timeMatrix = "",
    ) => buildPayload(values(overrides), editors({ timeMatrix }));
    const haversine = { distance_metric: "haversine" } as const;
    expect(payloadOf(haversine)).toMatchObject({ time_unit: "minutes" });
    for (const payload of [
      payloadOf({}),
      payloadOf({ distance_metric: "roads" }),
      payloadOf({ ...haversine, time_unit: null, speed_kmh: null, speed: 30 }),
      payloadOf(haversine, "[[0, 7], [7, 0]]"),
    ]) {
      expect(payload).not.toHaveProperty("time_unit");
    }
  });

  it("needs the unit for a speed in km/h", () => {
    const form = values({ distance_metric: "haversine", time_unit: null });
    expect(() => buildPayload(form, editors())).toThrow(
      "Choose the unit of your times",
    );
    expect(
      buildPayload({ ...form, speed_kmh: null, speed: 30 }, editors()).speed,
    ).toBe(30);
  });

  it("asks for road times instead of sending a speed", () => {
    const payload = buildPayload(
      values({
        distance_metric: "roads",
        travel_by: "foot",
        speed: 2.5,
        distance_scale: 10,
      }),
      editors(),
    );
    expect(payload).toMatchObject({
      speed: null,
      distance_scale: 1, // the field is hidden
      road_options: { travel_by: "foot", time_unit: "minutes" },
    });
    expect(buildPayload(values(), editors()).road_options).toBeNull();
  });

  it("knows the unit of the times only if it was chosen in the form", () => {
    const unitOf = (overrides: Partial<BuilderFormValues>, timeMatrix = "") => {
      const form = values({ speed: 2.5, time_unit: "seconds", ...overrides });
      return resultTimeUnit(form, buildPayload(form, editors({ timeMatrix })));
    };
    const table = "[[0, 7], [7, 0]]";
    expect(unitOf({ distance_metric: "roads" })).toBe("seconds");
    expect(unitOf({ distance_metric: "roads" }, table)).toBeNull();
    expect(unitOf({ distance_metric: "haversine" })).toBe("seconds");
    expect(unitOf({ distance_metric: "haversine" }, table)).toBeNull();
    expect(
      unitOf({
        distance_metric: "haversine",
        speed_kmh: null,
        time_unit: null,
      }),
    ).toBeNull();
    expect(unitOf({ distance_metric: "euclidean" })).toBeNull();
  });

  it("drops speed when a time matrix is given", () => {
    const payload = buildPayload(
      values({ speed: 2.5, distance_metric: "haversine" }),
      editors({ timeMatrix: "[[0, 7], [7, 0]]" }),
    );
    expect(payload).toMatchObject({
      distance_metric: "haversine",
      speed: null,
      time_matrix: [
        [0, 7],
        [7, 0],
      ],
    });
  });

  it("leaves both out by default", () => {
    const payload = buildPayload(values(), editors());
    expect(payload.speed).toBeNull();
    expect(payload.time_matrix).toBeNull();
  });

  it("ties time matrix errors to its editor", () => {
    expect(() =>
      buildPayload(values(), editors({ timeMatrix: "[[0, -1]]" })),
    ).toThrow("Travel time matrix, line 1: This cannot be negative, got `-1`.");
  });
});

describe("constraint preferences", () => {
  it("sends a constraint when the preference is on and the data has its fields", () => {
    const payload = buildPayload(values(), editors());
    expect(payload.constraints.capacity).toBe(true);
    expect(payload.constraints.time_windows).toBe(true);
  });

  it("lets the user turn an available constraint off", () => {
    const form = values();
    form.constraints.capacity = false;
    expect(buildPayload(form, editors()).constraints.capacity).toBe(false);
  });

  it("does not send a constraint the data cannot support", () => {
    const payload = buildPayload(
      values(),
      editors({
        vehicles: '[{"id": 1}]',
        locations: '[{"id": 0, "x": 0, "y": 0}]',
      }),
    );
    expect(payload.constraints.capacity).toBe(false);
    expect(payload.constraints.time_windows).toBe(false);
  });

  it("reports availability from the parsed data", () => {
    expect(
      constraintAvailability(
        [{ id: 0, time_window: [0, 10] }],
        [{ id: 1, capacity: null }],
      ),
    ).toEqual({ capacity: false, timeWindows: true });
  });
});

describe("objective prerequisites", () => {
  it("drops tardiness when time windows are not sent", () => {
    const form = values({ objective_tardiness_weight: 5 });
    form.constraints.time_windows = false;
    expect(buildPayload(form, editors()).objective.weights).toEqual({
      distance: 1,
    });

    const withWindows = values({ objective_tardiness_weight: 5 });
    expect(buildPayload(withWindows, editors()).objective.weights).toEqual({
      distance: 1,
      tardiness: 5,
    });
  });

  it("drops resource usage without a resources block", () => {
    const form = values({ objective_resource_usage_weight: 2 });
    expect(buildPayload(form, editors()).objective.weights).toEqual({
      distance: 1,
    });
    expect(
      buildPayload(
        form,
        editors({ resources: '{"usage": [0, 1], "capacities": [5]}' }),
      ).objective.weights,
    ).toEqual({ distance: 1, resource_usage: 2 });
  });
});

describe("builderFormSchema", () => {
  it("accepts the defaults once a name is set", () => {
    expect(builderFormSchema.safeParse(values()).success).toBe(true);
  });

  it("rejects fractional integer-only objective weights", () => {
    expect(
      builderFormSchema.safeParse(values({ objective_total_time_weight: 1.5 }))
        .success,
    ).toBe(false);
    expect(
      builderFormSchema.safeParse(values({ objective_vehicles_weight: 1.5 }))
        .success,
    ).toBe(false);
  });

  it("rejects fractional integer-only limits", () => {
    const withRouteTime = values();
    withRouteTime.constraints.max_route_time = 10.5;
    expect(builderFormSchema.safeParse(withRouteTime).success).toBe(false);

    const withTimeLimit = values();
    withTimeLimit.solver_options.time_limit_seconds = 2.5;
    expect(builderFormSchema.safeParse(withTimeLimit).success).toBe(false);
  });

  it("requires a search time for metaheuristics that never stop", () => {
    const form = values();
    form.solver_options.local_search_metaheuristic = "GUIDED_LOCAL_SEARCH";
    form.solver_options.time_limit_seconds = 0;
    const result = builderFormSchema.safeParse(form);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([
      "solver_options",
      "time_limit_seconds",
    ]);

    form.solver_options.time_limit_seconds = 5;
    expect(builderFormSchema.safeParse(form).success).toBe(true);

    form.solver_options.local_search_metaheuristic = "GREEDY_DESCENT";
    form.solver_options.time_limit_seconds = 0;
    expect(builderFormSchema.safeParse(form).success).toBe(true);
  });

  it.each([0, -1, Number.NaN])("rejects distance_scale %s", (scale) => {
    const result = builderFormSchema.safeParse(
      values({ distance_scale: scale }),
    );
    expect(result.success).toBe(false);
  });

  it("checks only the fields that the metric shows", () => {
    const isValid = (overrides: Partial<BuilderFormValues>) =>
      builderFormSchema.safeParse(values(overrides)).success;
    const wrong = { distance_scale: -1, speed: -1, speed_kmh: -1 };
    expect(isValid({ ...wrong, distance_metric: "roads" })).toBe(true);
    for (const distance_metric of ["euclidean", "matrix"] as const) {
      expect(isValid({ distance_metric, speed_kmh: -1 })).toBe(true);
      expect(isValid({ distance_metric, speed: -1 })).toBe(false);
    }
    expect(isValid({ distance_metric: "haversine", speed: -1 })).toBe(true);
    expect(isValid({ distance_metric: "haversine", speed_kmh: -1 })).toBe(
      false,
    );
  });
});

describe("DATA_PLACEHOLDERS", () => {
  it("contains valid JSON matching each editor's schema", () => {
    const cases = [
      [DATA_PLACEHOLDERS.locations, zLocation.array()],
      [DATA_PLACEHOLDERS.vehicles, zVehicle.array()],
      [DATA_PLACEHOLDERS.distanceMatrix, zDistanceMatrix],
      [DATA_PLACEHOLDERS.pickupsDeliveries, zPickupDeliveryPair.array()],
      [DATA_PLACEHOLDERS.keepApart, zKeepApart],
      [DATA_PLACEHOLDERS.penalties, zPenaltyNode.array()],
      [DATA_PLACEHOLDERS.resources, zResourceConstraint],
      [DATA_PLACEHOLDERS.timeMatrix, zTimeMatrix],
    ] as const;

    for (const [raw, schema] of cases) {
      expect(() => schema.parse(JSON.parse(raw))).not.toThrow();
    }
  });
});

describe("useBuilderStore", () => {
  beforeEach(() => {
    useBuilderStore.setState(useBuilderStore.getInitialState());
  });

  it("updates one editor without touching the others", () => {
    useBuilderStore.getState().setEditor("vehicles", VEHICLES);

    const state = useBuilderStore.getState().editors;
    expect(state.vehicles).toBe(VEHICLES);
    expect(state.locations).toBe("");
  });
});
