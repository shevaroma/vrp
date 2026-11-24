import { beforeEach, describe, expect, it } from "vitest";

import { buildPayload, useBuilderStore } from "@/lib/builder";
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
      depot_index: 0,
      distance_metric: "euclidean",
      distance_matrix: null,
      distance_scale: 1000,
      pickups_deliveries: null,
      penalties: null,
      resources: null,
      allow_partial_solution: false,
      objective: { primary: "distance", weights: { distance: 1 } },
    });
    expect(payload.locations).toHaveLength(2);
    expect(payload.vehicles).toEqual([{ id: 1, capacity: 10 }]);
    expect(payload.constraints).not.toHaveProperty("allow_split_deliveries");
  });

  it("parses optional editors when filled in", () => {
    const payload = buildPayload(
      values(),
      editors({
        pickupsDeliveries: '[{"pickup": 1, "delivery": 0}]',
        resources: '{"usage": [0, 1], "capacities": [5]}',
      }),
    );

    expect(payload.pickups_deliveries).toEqual([{ pickup: 1, delivery: 0 }]);
    expect(payload.resources).toEqual({ usage: [0, 1], capacities: [5] });
  });

  it("requires a distance matrix in matrix mode", () => {
    expect(() =>
      buildPayload(values({ distance_metric: "matrix" }), editors()),
    ).toThrow("distance matrix cannot be empty");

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
    ["fractional", 1.5],
    ["negative", -1],
    ["string", '"5"'],
  ])("rejects a %s demand", (_label, demand) => {
    const locations = `[{"id": 0, "x": 0, "y": 0, "demand": ${String(demand)}}]`;
    expect(() => buildPayload(values(), editors({ locations }))).toThrow(
      /Invalid Locations JSON/,
    );
  });

  it("reports which editor is missing", () => {
    expect(() => buildPayload(values(), editors({ vehicles: " " }))).toThrow(
      "Vehicles cannot be empty",
    );
  });
});

describe("builderFormSchema", () => {
  it("accepts the defaults once a name is set", () => {
    expect(builderFormSchema.safeParse(values()).success).toBe(true);
  });

  it.each([0, -1, Number.NaN])("rejects distance_scale %s", (scale) => {
    const result = builderFormSchema.safeParse(
      values({ distance_scale: scale }),
    );
    expect(result.success).toBe(false);
  });
});

describe("useBuilderStore", () => {
  beforeEach(() => {
    useBuilderStore.getState().resetEditors();
  });

  it("updates one editor without touching the others", () => {
    useBuilderStore.getState().setEditor("vehicles", VEHICLES);

    const state = useBuilderStore.getState().editors;
    expect(state.vehicles).toBe(VEHICLES);
    expect(state.locations).toBe("");
  });

  it("resets editors to fresh defaults", () => {
    useBuilderStore.getState().setEditor("locations", LOCATIONS);
    const reset = useBuilderStore.getState().resetEditors();

    expect(reset).toEqual(cloneEditorDefaults());
    expect(useBuilderStore.getState().editors.locations).toBe("");
  });
});
