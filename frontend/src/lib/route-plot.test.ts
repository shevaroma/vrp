import { describe, expect, it } from "vitest";

import {
  fitToView,
  plotRoutes,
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
      { width: 640, padding: 20 },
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
      { width: 640, padding: 20 },
    );

    expect(view.height).toBe(480);
    expect(view.points.map((point) => point.map(Math.round))).toEqual([
      [320, 460],
      [320, 20],
    ]);
  });

  it("centers a single point", () => {
    const view = fitToView([[3, 3]], { width: 640, padding: 20 });

    expect(view.points).toEqual([[320, 100]]);
  });
});

describe("plotRoutes", () => {
  const stops = [
    { id: 7, x: 10, y: 60 },
    { id: 8, x: 12, y: 60 },
  ];
  const points = projectLocations(stops, "roads") ?? [];
  const location_ids = [7, 8, 7];
  const plot = (path: [number, number][][] | null) => {
    const view = plotRoutes(stops, points, [{ location_ids, path }]);
    return { view, ...view.lines[0] };
  };

  it("draws straight lines without roads", () => {
    const { view, line, gaps } = plot(null);
    expect(line).toEqual([view.points[0], view.points[1], view.points[0]]);
    expect(gaps).toEqual([]);
  });

  it("follows roads around the stops and keeps them in view", () => {
    const there: [number, number][] = [
      [10, 60],
      [11, 63],
      [12, 60],
    ];
    const { view, line, gaps } = plot([there, there.toReversed()]);
    expect(line).toHaveLength(6);
    expect(line[0]).toEqual(view.points[0]);
    expect(gaps).toEqual([]);
    for (const [x, y] of line) {
      expect(x).toBeGreaterThanOrEqual(23.9);
      expect(x).toBeLessThanOrEqual(view.width - 23.9);
      expect(y).toBeGreaterThanOrEqual(23.9);
      expect(y).toBeLessThanOrEqual(view.height - 23.9);
    }
  });

  it("links a stop off the road to where the vehicle stops", () => {
    const { view, line, gaps } = plot([
      [
        [10, 60],
        [11.5, 60],
      ],
      [
        [11.5, 60],
        [10, 60],
      ],
    ]);
    expect(gaps).toEqual([[view.points[1], line[1]]]);
  });

  it("fits very long roads", () => {
    const leg = Array.from({ length: 300_000 }, (_, i): [number, number] => [
      i / 3000,
      60,
    ]);
    expect(plot([leg]).line).toHaveLength(leg.length);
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
      breaks: [],
      limits: [],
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
