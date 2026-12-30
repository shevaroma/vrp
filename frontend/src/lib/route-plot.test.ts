import { describe, expect, it } from "vitest";

import {
  fitToView,
  projectLocations,
  ROUTE_COLORS,
  routeColors,
} from "@/lib/route-plot";

describe("projectLocations", () => {
  it("uses euclidean x/y as they are", () => {
    expect(
      projectLocations(
        [
          { id: 0, x: 1, y: 2 },
          { id: 1, x: -3, y: 4 },
        ],
        "euclidean",
      ),
    ).toEqual([
      [1, 2],
      [-3, 4],
    ]);
  });

  it("scales longitude by the cosine of the mean latitude for haversine", () => {
    const projected = projectLocations(
      [
        { id: 0, x: 10, y: 60 },
        { id: 1, x: 12, y: 60 },
      ],
      "haversine",
    );

    expect(projected?.[0]?.[0]).toBeCloseTo(5);
    expect(projected?.[1]?.[0]).toBeCloseTo(6);
    expect(projected?.[1]?.[1]).toBe(60);
  });

  it("returns null without coordinates", () => {
    expect(projectLocations([{ id: 0, x: 1, y: 2 }], "matrix")).toBeNull();
    expect(projectLocations([{ id: 0, x: 1 }], "euclidean")).toBeNull();
    expect(projectLocations([], "euclidean")).toBeNull();
  });
});

describe("fitToView", () => {
  it("keeps the aspect ratio and flips y so up is up", () => {
    const view = fitToView(
      [
        [0, 0],
        [10, 0],
        [10, 5],
      ],
      640,
      20,
    );

    // 600 px for 10 units wide -> 60 px per unit, 300 px tall
    expect(view.height).toBe(340);
    expect(view.points).toEqual([
      [20, 320],
      [620, 320],
      [620, 20],
    ]);
  });

  it("caps the height of tall layouts and centers them", () => {
    const view = fitToView(
      [
        [0, 0],
        [0, 100],
      ],
      640,
      20,
    );

    expect(view.height).toBe(480);
    expect(view.points.map((point) => point.map(Math.round))).toEqual([
      [320, 460],
      [320, 20],
    ]);
  });

  it("centers a single point", () => {
    const view = fitToView([[3, 3]], 640, 20);

    expect(view.points).toEqual([[320, 100]]);
  });
});

describe("routeColors", () => {
  it("colors the used routes in order", () => {
    const route = (vehicle_index: number, used: boolean) => ({
      vehicle_id: vehicle_index,
      vehicle_index,
      used,
      location_ids: [0, 0],
      distance: 0,
    });

    const colors = routeColors([
      route(0, false),
      route(1, true),
      route(2, true),
    ]);

    expect([...colors]).toEqual([
      [1, ROUTE_COLORS[0]],
      [2, ROUTE_COLORS[1]],
    ]);
  });
});
