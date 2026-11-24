import { describe, expect, it } from "vitest";

import { cloneFormDefaults } from "@/lib/builder-defaults";
import {
  buildObjective,
  parseOptionalJSON,
  parseRequiredArray,
} from "@/lib/payload-utils";
import { penaltySchema, vehicleSchema } from "@/schemas/payload";

import type { BuilderFormValues, Vehicle } from "@/types/builder-models";

const formValues = (
  overrides: Partial<BuilderFormValues> = {},
): BuilderFormValues => ({ ...cloneFormDefaults(), ...overrides });

describe("buildObjective", () => {
  it("falls back to distance when every weight is zero", () => {
    expect(buildObjective(formValues())).toEqual({
      primary: "distance",
      weights: { distance: 1 },
    });
  });

  it("includes only positive weights", () => {
    const objective = buildObjective(
      formValues({
        objective_distance_weight: 2,
        objective_vehicles_weight: 0,
        objective_fixed_costs_weight: 0.5,
      }),
    );
    expect(objective.weights).toEqual({ distance: 2, fixed_costs: 0.5 });
  });

  it("keeps the primary objective when it has a weight", () => {
    const objective = buildObjective(
      formValues({
        objective_primary: "vehicles_used",
        objective_distance_weight: 1,
        objective_vehicles_weight: 10,
      }),
    );
    expect(objective.primary).toBe("vehicles_used");
  });

  it("moves the primary objective to a weighted key when it has none", () => {
    const objective = buildObjective(
      formValues({
        objective_primary: "distance",
        objective_vehicles_weight: 10,
      }),
    );
    expect(objective).toEqual({
      primary: "vehicles_used",
      weights: { vehicles_used: 10 },
    });
  });
});

describe("parseOptionalJSON", () => {
  const schema = penaltySchema.array();

  it("returns null for blank input", () => {
    expect(parseOptionalJSON("penalties", "  \n", schema)).toBeNull();
  });

  it("parses valid JSON against the schema", () => {
    expect(
      parseOptionalJSON("penalties", '[{"node": 2, "penalty": 50}]', schema),
    ).toEqual([{ node: 2, penalty: 50 }]);
  });

  it("names the editor when JSON is malformed", () => {
    expect(() => parseOptionalJSON("penalties", "[{", schema)).toThrow(
      /^Invalid penalties JSON/,
    );
  });

  it("rejects values the schema does not allow", () => {
    expect(() =>
      parseOptionalJSON("penalties", '[{"node": 2, "penalty": 0}]', schema),
    ).toThrow(/Invalid penalties JSON/);
  });
});

describe("parseRequiredArray", () => {
  it("requires a value", () => {
    expect(() => parseRequiredArray("vehicles", "", vehicleSchema)).toThrow(
      "Vehicles cannot be empty",
    );
  });

  it("parses an array of items", () => {
    expect(
      parseRequiredArray<Vehicle>(
        "vehicles",
        '[{"id": 1, "capacity": 10}]',
        vehicleSchema,
      ),
    ).toEqual([{ id: 1, capacity: 10 }]);
  });

  it("rejects unknown keys", () => {
    expect(() =>
      parseRequiredArray("vehicles", '[{"id": 1, "speed": 5}]', vehicleSchema),
    ).toThrow(/Invalid Vehicles JSON/);
  });
});
