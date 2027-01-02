import { describe, expect, it } from "vitest";

import { cloneEditorDefaults, cloneFormDefaults } from "@/lib/builder-defaults";
import {
  buildHash,
  decodeEditors,
  encodeEditors,
  formValuesToParams,
  paramsToFormValues,
  readHash,
} from "@/lib/share-state";

describe("form values in the query string", () => {
  it("omits fields that match the defaults", () => {
    const defaults = cloneFormDefaults();
    expect(formValuesToParams(defaults, defaults).toString()).toBe("");
  });

  it("round-trips every kind of changed field", () => {
    const defaults = cloneFormDefaults();
    const values = cloneFormDefaults();
    values.name = "Kyiv depots";
    values.distance_metric = "matrix";
    values.distance_scale = 1000;
    values.travel_by = "bike";
    values.depot_id = 100;
    values.speed = 2.5;
    values.constraints.capacity = false;
    values.constraints.max_route_time = 480;
    values.constraints.last_in_first_out = true;
    values.solver_options.first_solution_strategy = "SAVINGS";
    values.solver_options.local_search_metaheuristic = "GUIDED_LOCAL_SEARCH";
    values.solver_options.log_search = true;
    values.objective_tardiness_weight = 7;

    const params = formValuesToParams(values, defaults);
    expect(params.get("constraints.capacity")).toBe("false");
    expect(paramsToFormValues(params, defaults).values).toEqual(values);
  });

  it("keeps defaults for invalid or unknown params", () => {
    const defaults = cloneFormDefaults();
    const params = new URLSearchParams(
      "distance_scale=abc&depot_id=&constraints.capacity=maybe&distance_metric=bogus&solver_options.first_solution_strategy=BOGUS&unknown=1",
    );
    expect(paramsToFormValues(params, defaults).values).toEqual(defaults);
  });

  it("keeps the average speed, also when it was cleared", () => {
    const defaults = cloneFormDefaults();
    for (const speed_kmh of [28.5, null]) {
      const values = { ...cloneFormDefaults(), speed_kmh };
      values.distance_metric = "haversine";
      values.time_unit = "seconds";
      const params = formValuesToParams(values, defaults);
      expect(paramsToFormValues(params, defaults).values).toEqual(values);
    }
  });

  it("keeps a time unit that is still to be chosen", () => {
    const defaults = cloneFormDefaults();
    const values = { ...cloneFormDefaults(), time_unit: null };
    values.distance_metric = "roads";
    const params = formValuesToParams(values, defaults);
    expect(paramsToFormValues(params, defaults).values).toEqual(values);
  });

  it("converts the speed of an older link with real coordinates", () => {
    const params = new URLSearchParams("distance_metric=haversine&speed=500");
    const { values, notes } = paramsToFormValues(params, cloneFormDefaults());
    expect(values).toMatchObject({
      speed: null,
      speed_kmh: 30,
      time_unit: "minutes",
    });
    expect(notes).toEqual([expect.stringContaining("read as minutes")]);
  });

  it("keeps the speed of an older link that could be in two units", () => {
    const defaults = cloneFormDefaults();
    const old = new URLSearchParams("distance_metric=haversine&speed=33.3");
    const { values, notes } = paramsToFormValues(old, defaults);
    expect(values).toMatchObject({
      speed: 33.3,
      speed_kmh: null,
      time_unit: null,
    });
    expect(notes).toEqual([expect.stringContaining("Choose the unit")]);

    // The page writes its own link, which must not decide it either.
    const params = formValuesToParams(values, defaults);
    expect(paramsToFormValues(params, defaults)).toEqual({ values, notes: [] });
  });

  it("does not mutate the defaults", () => {
    const defaults = cloneFormDefaults();
    paramsToFormValues(
      new URLSearchParams("constraints.capacity=false"),
      defaults,
    );
    expect(defaults).toEqual(cloneFormDefaults());
  });
});

describe("editors in the hash", () => {
  it("returns null when every editor is empty", async () => {
    expect(await encodeEditors(cloneEditorDefaults())).toBeNull();
  });

  it("round-trips editor contents through a URL-safe string", async () => {
    const editors = {
      ...cloneEditorDefaults(),
      locations: JSON.stringify(
        Array.from({ length: 200 }, (_, id) => ({
          id,
          x: id,
          y: 0,
          name: "Київ",
        })),
      ),
      vehicles: '[{"id": 1, "capacity": 10}]',
      timeMatrix: "[[0, 5], [5, 0]]",
    };

    const encoded = await encodeEditors(editors);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect((encoded ?? "").length).toBeLessThan(editors.locations.length);
    expect(await decodeEditors(encoded ?? "")).toEqual({
      locations: editors.locations,
      vehicles: editors.vehicles,
      timeMatrix: editors.timeMatrix,
    });
  });

  it("rejects corrupt data", async () => {
    await expect(decodeEditors("not-valid-data")).rejects.toThrow();
  });
});

describe("the hash of a link", () => {
  const withNames = (count: number) => ({
    ...cloneEditorDefaults(),
    locations: Array.from({ length: count }, (_, id) =>
      Math.sin(id).toString(),
    ).join(),
  });

  it("holds the editors, or says that they don't fit", async () => {
    expect(await buildHash(cloneEditorDefaults())).toEqual({
      hash: "",
      size: "short",
    });
    const short = await buildHash(withNames(10));
    expect(short.size).toBe("short");
    const { encoded } = readHash(short.hash);
    expect(await decodeEditors(encoded ?? "")).toEqual({
      locations: withNames(10).locations,
    });
    expect((await buildHash(withNames(2_000))).size).toBe("long");

    const left = await buildHash(withNames(120_000));
    expect(left.size).toBe("too long");
    expect(left.hash.length).toBeLessThan(20);
    expect(readHash(left.hash)).toEqual({ encoded: null, isLeftOut: true });
  });

  it.each(["#d", "#data", "#data="])("knows that %s was cut off", (hash) => {
    expect(() => readHash(hash)).toThrow();
  });

  it.each(["", "#", "#top"])("finds no plan in '%s'", (hash) => {
    expect(readHash(hash)).toEqual({ encoded: null, isLeftOut: false });
  });
});
