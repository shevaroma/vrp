import { describe, expect, it } from "vitest";

import { buildPayload } from "@/lib/builder";
import { cloneFormDefaults } from "@/lib/builder-defaults";
import { parseConfig } from "@/lib/load-config";

import type { RoutingConfigPayload } from "@/api/schemas";

const MINIMAL = {
  locations: [{ id: 0, x: 0, y: 0 }],
  vehicles: [{ id: 1 }],
};

const FULL: RoutingConfigPayload = {
  name: "Morning run",
  description: "notes",
  locations: [
    { id: 0, x: 0, y: 0, time_window: [0, 100] },
    { id: 1, x: 3, y: 4, demand: 2, skills: ['a "b" [c', "d\ne"] },
  ],
  depot_id: 1,
  vehicles: [{ id: 1, capacity: 5 }],
  distance_metric: "matrix",
  distance_matrix: [
    [0, 5],
    [5, 0],
  ],
  distance_scale: 2,
  road_options: null,
  speed: null,
  time_matrix: [
    [0, 9],
    [9, 0],
  ],
  constraints: {
    capacity: false,
    time_windows: true,
    max_route_distance: 50.5,
    max_route_time: 60,
    last_in_first_out: true,
  },
  objective: { weights: { vehicles_used: 200, tardiness: 3 } },
  solver_options: {
    first_solution_strategy: "SAVINGS",
    local_search_metaheuristic: "TABU_SEARCH",
    time_limit_seconds: 30,
    log_search: true,
  },
  pickups_deliveries: [{ pickup_id: 0, delivery_id: 1, max_ride_time: 20 }],
  keep_apart: [["food", "paint"]],
  penalties: [{ location_id: 1, penalty: 7 }],
  resources: { name: "Fuel", usage: [0, -1], capacities: [4] },
  allow_partial_solution: true,
};

const load = (config: unknown) => parseConfig(JSON.stringify(config));

describe("parseConfig", () => {
  it("restores exactly what Download JSON saved", () => {
    const { values, editors } = load(FULL);
    expect(buildPayload(values, editors)).toEqual(FULL);
  });

  it("uses the form's defaults for settings the file leaves out", () => {
    expect(load(MINIMAL).values).toEqual(cloneFormDefaults());
  });

  it("shows the speed of a file with real coordinates in km/h", () => {
    const config = { ...MINIMAL, distance_metric: "haversine" };
    const { values, editors } = load({ ...config, speed: 583 });
    expect(values).toMatchObject({ speed_kmh: 34.98, time_unit: "minutes" });
    expect(buildPayload(values, editors).speed).toBe(583);

    expect(load(config).values.speed_kmh).toBeNull();
    expect(load({ ...config, time_matrix: [[0]] }).values.speed_kmh).toBe(35);
  });

  it("restores how to travel on real roads", () => {
    const road_options = { travel_by: "bike", time_unit: "hours" };
    const config = { ...MINIMAL, distance_metric: "roads" };
    const { values, editors } = load({ ...config, road_options });
    expect(values).toMatchObject(road_options);
    expect(buildPayload(values, editors)).toMatchObject({
      distance_metric: "roads",
      road_options,
    });

    // The times could be in any unit, so the user has to choose it.
    const unknown = load(config);
    expect(unknown.values).toMatchObject({ travel_by: "car", time_unit: null });
    expect(buildPayload(unknown.values, unknown.editors)).toMatchObject({
      road_options: { travel_by: "car", time_unit: null },
    });
  });

  it("follows the backend when the constraints block omits a rule", () => {
    const vehicles = [{ id: 1, capacity: 5 }];
    const { values } = load({ ...MINIMAL, vehicles, constraints: {} });
    expect(values.constraints.capacity).toBe(false);
  });

  it("accepts search options in any case, like the backend", () => {
    const { values } = load({
      ...MINIMAL,
      solver_options: {
        first_solution_strategy: " savings ",
        local_search_metaheuristic: "Tabu_Search",
      },
    });
    expect(values.solver_options).toMatchObject({
      first_solution_strategy: "SAVINGS",
      local_search_metaheuristic: "TABU_SEARCH",
      time_limit_seconds: 10,
    });
  });

  it("writes one entry per line", () => {
    expect(load(FULL).editors.locations.split("\n")[1]).toBe(
      '  {"id": 0, "x": 0, "y": 0, "time_window": [0, 100]},',
    );
  });

  it.each([
    ["{", /^Line 1: A `}` is missing at the end\.$/],
    ["[]", /^Line 1: This must be fields in curly brackets, not a list\.$/],
    ['{\n"locations": [{"id": 0}]}', /^Line 1: `vehicles` is missing\.$/],
    [
      JSON.stringify({ ...MINIMAL, extra: 1 }),
      /^Line 1: There is no field `extra`\.$/,
    ],
    [
      JSON.stringify({ ...MINIMAL, objective: { weights: { speed: 1 } } }),
      /^Line 1: There is no field `speed`\.$/,
    ],
    [
      JSON.stringify({ ...MINIMAL, distance_metric: "matrix" }),
      /needs a `distance_matrix`/,
    ],
  ])("explains what is wrong with %s", (text, message) => {
    expect(() => parseConfig(text)).toThrow(message);
  });
});
