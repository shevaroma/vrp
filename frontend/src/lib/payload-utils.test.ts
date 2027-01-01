import { describe, expect, it } from "vitest";

import { zPenaltyNode, zVehicle } from "@/api/schemas";
import { cloneFormDefaults } from "@/lib/builder-defaults";
import {
  buildObjective,
  parseOptionalJSON,
  parseRequiredArray,
  PayloadError,
} from "@/lib/payload-utils";

import type { BuilderFormValues } from "@/types/builder-models";

const formValues = (
  overrides: Partial<BuilderFormValues> = {},
): BuilderFormValues => ({ ...cloneFormDefaults(), ...overrides });

const ALL_APPLICABLE = { timeWindows: true, resources: true };

const catchError = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to throw");
};

describe("buildObjective", () => {
  it("minimizes distance by default", () => {
    expect(buildObjective(formValues(), ALL_APPLICABLE)).toEqual({
      weights: { distance: 1 },
    });
  });

  it("keeps distance when another weight is added", () => {
    expect(
      buildObjective(
        formValues({ objective_vehicles_weight: 5 }),
        ALL_APPLICABLE,
      ).weights,
    ).toEqual({ distance: 1, vehicles_used: 5 });
  });

  it("falls back to distance when every weight is zero", () => {
    expect(
      buildObjective(
        formValues({ objective_distance_weight: 0 }),
        ALL_APPLICABLE,
      ),
    ).toEqual({ weights: { distance: 1 } });
  });

  it("includes only positive weights", () => {
    const objective = buildObjective(
      formValues({
        objective_distance_weight: 2,
        objective_vehicles_weight: 0,
        objective_fixed_costs_weight: 0.5,
      }),
      ALL_APPLICABLE,
    );
    expect(objective.weights).toEqual({ distance: 2, fixed_costs: 0.5 });
  });

  it("includes the time, tardiness, resource and balance weights", () => {
    const objective = buildObjective(
      formValues({
        objective_total_time_weight: 1,
        objective_tardiness_weight: 2,
        objective_resource_usage_weight: 3,
        objective_max_route_weight: 4,
      }),
      ALL_APPLICABLE,
    );
    expect(objective.weights).toEqual({
      distance: 1,
      total_time: 1,
      tardiness: 2,
      resource_usage: 3,
      minimize_max_route: 4,
    });
  });
});

describe("parseOptionalJSON", () => {
  const schema = zPenaltyNode.array();

  it("returns null for blank input", () => {
    expect(parseOptionalJSON("penalties", "  \n", schema)).toBeNull();
  });

  it("parses valid JSON against the schema", () => {
    expect(
      parseOptionalJSON(
        "penalties",
        '[{"location_id": 2, "penalty": 50}]',
        schema,
      ),
    ).toEqual([{ location_id: 2, penalty: 50 }]);
  });

  it("tags errors with the editor key, not just the label", () => {
    const error = catchError(() =>
      parseOptionalJSON("pickupsDeliveries", "[{", schema),
    );
    expect(error).toBeInstanceOf(PayloadError);
    expect((error as PayloadError).problem).toMatchObject({
      place: "pickupsDeliveries",
      mistakes: [{ line: 1, start: 2, end: 2 }],
      hidden: 0,
    });
    expect((error as PayloadError).message).toBe(
      "Pickup & delivery pairs, line 1: A `}` is missing at the end.",
    );
  });

  it("names the editor when JSON is malformed", () => {
    expect(() => parseOptionalJSON("penalties", "[{", schema)).toThrow(
      /^Penalties, line 1: /,
    );
  });

  it("rejects values the schema does not allow", () => {
    expect(() =>
      parseOptionalJSON(
        "penalties",
        '[{"location_id": 2, "penalty": 0}]',
        schema,
      ),
    ).toThrow(/^Penalties, line 1: `penalty` must be above 0, got `0`\.$/);
  });
});

describe("parseRequiredArray", () => {
  it("requires a value", () => {
    expect(() => parseRequiredArray("vehicles", "", zVehicle)).toThrow(
      "Vehicles cannot be empty.",
    );
  });

  it("parses an array of items", () => {
    expect(
      parseRequiredArray("vehicles", '[{"id": 1, "capacity": 10}]', zVehicle),
    ).toEqual([{ id: 1, capacity: 10 }]);
  });

  it("tags errors with the editor and names the offending field", () => {
    const caught = catchError(() =>
      parseRequiredArray("vehicles", '[{"id": "one"}]', zVehicle),
    );
    expect(caught).toBeInstanceOf(PayloadError);
    expect((caught as PayloadError).problem.place).toBe("vehicles");
    expect((caught as PayloadError).message).toBe(
      'Vehicles, line 1: `id` must be a number, not `"one"`.',
    );
  });

  it("points to an unknown key's line, counting leading blank lines", () => {
    expect(() =>
      parseRequiredArray(
        "vehicles",
        '\n[\n{"id": 1,\n"colour": "red"}]',
        zVehicle,
      ),
    ).toThrow("Vehicles, line 4: There is no field `colour`.");
  });

  it("lists only the first few problems", () => {
    const caught = catchError(() =>
      parseRequiredArray(
        "vehicles",
        `[${Array(8).fill("{}").join()}]`,
        zVehicle,
      ),
    );
    const { problem, message } = caught as PayloadError;
    expect(problem.mistakes).toHaveLength(5);
    expect(problem.hidden).toBe(3);
    expect(message).toBe("Vehicles, line 1: `id` is missing. And 7 more.");
  });
});
