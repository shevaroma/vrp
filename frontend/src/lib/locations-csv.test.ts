import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { cloneEditorDefaults, cloneFormDefaults } from "@/lib/builder-defaults";
import { parseLocationsCsv, withLocations } from "@/lib/locations-csv";

import type { DistanceMetric } from "@/api/schemas";

const read = (text: string, metric: DistanceMetric = "euclidean") =>
  parseLocationsCsv(text, metric);

describe("parseLocationsCsv", () => {
  it("knows common headers in any order, and lists the others", () => {
    const csv = read(
      'Latitude,LONGITUDE,Stop ID,Customer,Qty,service_time,Phone\n48.85,2.35,7,"Smith, Ltd",3,10,555\n48.86,2.33,9,,,,\n',
    );
    expect(csv.mistakes).toEqual([]);
    expect(csv.locations).toEqual([
      {
        id: 7,
        name: "Smith, Ltd",
        x: 2.35,
        y: 48.85,
        demand: 3,
        service_time: 10,
      },
      { id: 9, x: 2.33, y: 48.86 },
    ]);
    expect(csv.columns).toMatchObject({ x: "LONGITUDE", y: "Latitude" });
    expect(csv.ignored).toEqual(["Phone"]);
    expect(csv.onEarth).toBe(true);
  });

  it("reads the guide's sample", () => {
    const sample = new URL("../../../guide/public/stops.txt", import.meta.url);
    const csv = read(readFileSync(sample, "utf8"));
    expect(csv.mistakes).toEqual([]);
    expect(csv.ignored).toEqual([]);
    expect(csv.locations).toHaveLength(7);
    expect(csv.locations[2].name).toBe("Café de Flore, Saint-Germain");
  });

  it("takes x and y as they are, and numbers rows without ids", () => {
    const csv = read("x,y\n10,-20.5\n.5,1e2");
    expect(csv.locations).toEqual([
      { id: 1, x: 10, y: -20.5 },
      { id: 2, x: 0.5, y: 100 },
    ]);
    expect(csv.onEarth).toBe(false);
  });

  it("never mixes two pairs of coordinates", () => {
    expect(read("x,y,lat\n1,2,3").locations).toEqual([{ id: 1, x: 1, y: 2 }]);
    expect(read("x,y,lat,lon\n1,2,3,4").locations).toEqual([
      { id: 1, x: 4, y: 3 },
    ]);
  });

  it("reads decimal commas where commas don't separate cells", () => {
    expect(read("x;y\n2,35;48,85").locations).toEqual([
      { id: 1, x: 2.35, y: 48.85 },
    ]);
  });

  it.each([
    ["a name", "id,x,y\nA1,1,2", /^Row 2: `id` must be .*"A1".*`name`/],
    [
      "a repeated id",
      "No,x,y\n4,1,2\n\n4,3,4",
      "Row 4: The `No` 4 is already in row 2.",
    ],
    ["a missing id", "id,x,y\n,1,2", "Row 2: `id` is missing."],
    ["a missing coordinate", "lon,lat\n2.3,", "Row 2: `lat` is empty."],
    [
      "a demand with a unit",
      "x,y,Qty\n1,2,4 kg",
      'Row 2: `Qty` must be a number, not `"4 kg"`.',
    ],
    [
      "a negative demand",
      "x,y,Qty\n1,2,-4",
      "Row 2: `Qty` cannot be negative, got `-4`.",
    ],
    [
      "swapped coordinates",
      "lon,lat\n48.8,122.4",
      /^Row 2: The latitude must be between -90 and 90, not 122.4. Are longitude and latitude swapped\?/,
    ],
    [
      "an unquoted comma",
      "name,x,y\nSmith, Ltd,1,2",
      /^Row 2: There are more cells than columns/,
    ],
  ])("names the row with %s", (_label, text, message) => {
    const [first] = read(text).mistakes;
    expect(first).toEqual(
      typeof message === "string" ? message : expect.stringMatching(message),
    );
  });

  it("lists the first mistakes and counts the rest", () => {
    const csv = read(`x,y\n${"a,1\n".repeat(8)}`);
    expect(csv.mistakes).toHaveLength(5);
    expect(csv.hidden).toBe(3);
  });

  it.each([
    ["", "needs a row with the names"],
    ["x,y\n", "needs a row with the names"],
    [
      "1,2\n3,4",
      "There is none for `longitude` (or `x`) or `latitude` (or `y`).",
    ],
    ["name,lon\nA,1", "There is none for `latitude` (or `y`)."],
  ])("refuses a table without coordinates: %j", (text, message) => {
    expect(() => read(text)).toThrow(message);
  });

  it("needs no coordinates next to a distance matrix", () => {
    expect(read("name\nA", "matrix").locations).toEqual([{ id: 1, name: "A" }]);
  });
});

describe("withLocations", () => {
  const plan = () => ({
    values: cloneFormDefaults(),
    editors: cloneEditorDefaults(),
  });

  it("keeps the metric, the vehicles and a depot that still exists", () => {
    const before = plan();
    before.values.depot_id = 2;
    before.values.distance_metric = "matrix";
    before.editors.vehicles = '[{"id": 5}]';
    const { plan: after, changes } = withLocations(
      read("id,lon,lat\n1,2,3\n2,3,4", "matrix"),
      before,
    );
    expect(after.values).toEqual(before.values);
    expect(after.editors.vehicles).toBe('[{"id": 5}]');
    expect(changes).toEqual([]);
  });

  it("says what else changes", () => {
    const before = plan();
    before.values.depot_id = 8;
    const { plan: after, changes } = withLocations(
      read("name,lon,lat,service\nCaf\uFFFD,2,3,5"),
      before,
    );
    expect(after.values).toMatchObject({
      depot_id: null,
      distance_metric: "haversine",
    });
    expect(JSON.parse(after.editors.vehicles)).toEqual([{ id: 1 }]);
    expect(changes).toHaveLength(6);
  });
});
