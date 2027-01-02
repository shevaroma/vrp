import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { zRoutingConfig } from "@/api/schemas";
import { buildPayload } from "@/lib/builder";
import { cloneFormDefaults } from "@/lib/builder-defaults";
import { parseConfig } from "@/lib/load-config";
import { TIME_UNIT_OPTIONS } from "@/lib/speed";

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

/** The request that Solve sends for a file. */
const requestFor = (config: unknown) => {
  const { values, editors } = load(config);
  return buildPayload(values, editors);
};

const withoutEmpty = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(withoutEmpty)
    : typeof value === "object" && value !== null
      ? Object.fromEntries(
          Object.entries(value)
            .filter(([, item]) => item != null)
            .map(([key, item]) => [key, withoutEmpty(item)]),
        )
      : value;

/** What the API makes of a configuration, with its defaults filled in. */
const meaning = (config: unknown) => {
  // The name isn't a rule, and a goal with the weight 0 isn't one either.
  const plan = { ...zRoutingConfig.parse(config), name: null };
  const weights = Object.entries(plan.objective.weights ?? {}).filter(
    ([, weight]) => weight,
  );
  return withoutEmpty({
    ...plan,
    objective:
      weights.length > 0 ? Object.fromEntries(weights) : { distance: 1 },
  });
};

const DATA = {
  locations: [
    { id: 0, x: 0, y: 0 },
    { id: 1, x: 3, y: 4, demand: 2, time_window: [0, 9] },
  ],
  vehicles: [{ id: 1, capacity: 1 }],
};

const EXAMPLES = new URL("../../../guide/examples/", import.meta.url);
const examples = readdirSync(EXAMPLES).map((file): [string, unknown] => [
  file,
  JSON.parse(readFileSync(new URL(file, EXAMPLES), "utf8")),
]);

describe("the meaning of a file", () => {
  it.each<[string, object]>([
    ["no constraints", {}],
    ["empty constraints", { constraints: {} }],
    ["capacity alone", { constraints: { capacity: true } }],
    ["time windows alone", { constraints: { time_windows: true } }],
    ["a limit alone", { constraints: { max_route_time: 60 } }],
    ["both off", { constraints: { capacity: false, time_windows: false } }],
    ["both on", { constraints: { capacity: true, time_windows: true } }],
    ["no weights", { objective: {} }],
    ["empty weights", { objective: { weights: {} } }],
    ["null weights", { objective: { weights: null } }],
    ["a weight of 0", { objective: { weights: { distance: 0 } } }],
    ["another goal", { objective: { weights: { total_time: 2 } } }],
    ["some search options", { solver_options: { time_limit_seconds: 0 } }],
    ["a limit of 0", { constraints: { max_route_distance: 0 } }],
    [
      "an unused distance matrix",
      {
        distance_matrix: [
          [0, 1],
          [1, 0],
        ],
      },
    ],
  ])("stays the same with %s", (_label, settings) => {
    const file = { ...DATA, ...settings };
    expect(meaning(requestFor(file))).toEqual(
      meaning({ ...file, distance_matrix: null }),
    );
  });

  it.each(examples)("stays the same for the guide's %s", (_name, file) => {
    const request = requestFor(file);
    expect(meaning(request)).toEqual(meaning(file));
    expect(load(file).notes).toEqual([]);
    // Download JSON writes the request, so loading it again changes nothing.
    expect(requestFor(request)).toEqual(request);
  });

  it("turns a constraint on later if the file had no data for it", () => {
    const { values, editors } = load({ ...MINIMAL, constraints: {} });
    const vehicles = '[{"id": 1, "capacity": 5}]';
    expect(buildPayload(values, editors).constraints.capacity).toBe(false);
    expect(
      buildPayload(values, { ...editors, vehicles }).constraints.capacity,
    ).toBe(true);
  });

  it.each<[RegExp[], object]>([
    [[/capacities but doesn't turn on/, /time windows but doesn't/], {}],
    [[/time windows but doesn't/], { constraints: { capacity: false } }],
    [[], { constraints: { capacity: false, time_windows: false } }],
    [
      [/`tardiness` weight, which needs time windows/],
      {
        constraints: { capacity: true, time_windows: false },
        objective: { weights: { tardiness: 1 } },
      },
    ],
    [
      [/`resource_usage` weight, which needs `resources`/],
      {
        constraints: { capacity: true, time_windows: true },
        objective: { weights: { resource_usage: 1 } },
      },
    ],
    [
      [/Only the matrix is used/],
      {
        constraints: { capacity: true, time_windows: true },
        speed: 2,
        time_matrix: [
          [0, 1],
          [1, 0],
        ],
      },
    ],
    [
      [/real roads have their own travel times/],
      {
        constraints: { capacity: true, time_windows: true },
        distance_metric: "roads",
        speed: 2,
      },
    ],
  ])("is explained where it may surprise: %s", (expected, settings) => {
    const { notes } = load({ ...DATA, ...settings });
    expect(notes).toHaveLength(expected.length);
    expected.forEach((pattern, index) => {
      expect(notes[index]).toMatch(pattern);
      expect(notes[index]).toMatch(/^[A-Z].*\.$/);
    });
  });
});

describe("parseConfig", () => {
  it("restores exactly what Download JSON saved", () => {
    const { values, editors } = load(FULL);
    expect(buildPayload(values, editors)).toEqual(FULL);
  });

  it("uses the form's defaults for settings the file leaves out", () => {
    expect(load(MINIMAL).values).toEqual(cloneFormDefaults());
  });

  it("loads any form that can be saved", () => {
    const { editors } = load(DATA);
    const numbers = [Number.NaN, -1, 0, 0.5, 7, 1e9, 1e300, Infinity, null];
    const fields = [
      "distance_scale",
      "speed",
      "constraints.max_route_distance",
      "constraints.max_route_time",
      "solver_options.time_limit_seconds",
      "objective_vehicles_weight",
      "objective_distance_weight",
    ];
    const outcomes = fields.flatMap((field) =>
      numbers.map((number) => {
        const values = cloneFormDefaults();
        const path = field.split(".");
        const parent: unknown =
          path.length > 1 ? Reflect.get(values, path[0]) : values;
        Reflect.set(parent as object, path[path.length - 1], number);
        let request;
        try {
          request = buildPayload(values, editors);
        } catch (error) {
          expect((error as Error).message).toMatch(/^[A-Z].*\.$/);
          return "refused";
        }
        expect(requestFor(request)).toEqual(request);
        return "saved";
      }),
    );
    expect(new Set(outcomes)).toEqual(new Set(["saved", "refused"]));
  });

  const ON_EARTH = { ...MINIMAL, distance_metric: "haversine" };

  it("shows the speed of a file with real coordinates in km/h", () => {
    const { values, notes } = load({ ...ON_EARTH, speed: 583 });
    expect(values).toMatchObject({ speed_kmh: 34.98, time_unit: "minutes" });
    expect(notes).toEqual([expect.stringContaining("read as minutes")]);
    expect(requestFor({ ...ON_EARTH, speed: 583 })).toMatchObject({
      speed: 583,
      time_unit: "minutes",
    });

    const nothing = { speed_kmh: null, time_unit: null };
    expect(load(ON_EARTH).values).toMatchObject(nothing);
    const withTable = { ...ON_EARTH, time_matrix: [[0]] };
    expect(load(withTable).values.speed_kmh).toBe(35);
  });

  it.each(TIME_UNIT_OPTIONS)("reloads any speed with times in %s", (unit) => {
    for (const kmh of [2, 5, 35, 120, 250]) {
      const form = { ...cloneFormDefaults(), speed_kmh: kmh, time_unit: unit };
      form.distance_metric = "haversine";
      const saved = buildPayload(form, load(MINIMAL).editors);
      const { values, notes } = load(saved);
      expect(values).toMatchObject({ speed_kmh: kmh, time_unit: unit });
      expect(notes).toEqual([]);
      expect(requestFor(saved)).toEqual(saved);
    }
  });

  it("doesn't decide between two units for an older file", () => {
    const old = { ...ON_EARTH, speed: 33.33333333 };
    const { values, notes } = load(old);
    expect(values).toMatchObject({
      speed: 33.33333333,
      speed_kmh: null,
      time_unit: null,
    });
    expect(notes).toEqual([
      expect.stringContaining("120 km/h with seconds or 2 km/h with minutes"),
    ]);
    expect(requestFor(old).speed).toBe(33.33333333);
    expect(requestFor(old)).not.toHaveProperty("time_unit");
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
    [
      JSON.stringify({ ...MINIMAL, vehicles: [] }),
      /`vehicles` cannot be empty/,
    ],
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
