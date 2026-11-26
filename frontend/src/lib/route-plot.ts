import type { DistanceMetric, Location, SolveRoute } from "@/api/schemas";

export type Point = readonly [number, number];

/** Route colors, assigned in order to the used vehicles; red is kept for dropped nodes. */
export const ROUTE_COLORS = [
  "#2563eb",
  "#ea580c",
  "#16a34a",
  "#9333ea",
  "#0891b2",
  "#db2777",
  "#ca8a04",
  "#4f46e5",
  "#65a30d",
  "#0d9488",
] as const;

/** vehicle_index -> color for each used route. */
export const routeColors = (routes: SolveRoute[]): Map<number, string> =>
  new Map(
    routes
      .filter((route) => route.used)
      .map((route, i) => [
        route.vehicle_index,
        ROUTE_COLORS[i % ROUTE_COLORS.length],
      ]),
  );

/**
 * Plane coordinates (y up) for each location, or null when there are none to plot.
 *
 * Euclidean uses x/y as they are. Haversine reads x as longitude and y as latitude
 * and projects them equirectangularly: longitude is scaled by cos(mean latitude),
 * so distances look right near the data.
 */
export const projectLocations = (
  locations: Location[],
  metric: DistanceMetric,
): Point[] | null => {
  if (metric === "matrix" || locations.length === 0) {
    return null;
  }
  const coords: Point[] = [];
  for (const { x, y } of locations) {
    if (x == null || y == null) {
      return null;
    }
    coords.push([x, y]);
  }
  if (metric === "euclidean") {
    return coords;
  }
  const meanLat = coords.reduce((sum, [, lat]) => sum + lat, 0) / coords.length;
  const k = Math.cos((meanLat * Math.PI) / 180);
  return coords.map(([lon, lat]) => [lon * k, lat]);
};

export interface PlotView {
  width: number;
  height: number;
  /** SVG coordinates (y down), in location order. */
  points: Point[];
}

const MIN_INNER_HEIGHT = 160;
const MAX_INNER_HEIGHT = 440;

/** Scales points uniformly into a `width`-wide SVG box, flipping y so up is up. */
export const fitToView = (
  points: Point[],
  width = 640,
  padding = 24,
): PlotView => {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const minX = Math.min(...xs);
  const maxY = Math.max(...ys);
  const dx = Math.max(...xs) - minX;
  const dy = maxY - Math.min(...ys);

  const innerWidth = width - 2 * padding;
  let scale = dx > 0 ? innerWidth / dx : Infinity;
  if (dy * scale > MAX_INNER_HEIGHT) {
    scale = MAX_INNER_HEIGHT / dy;
  }
  if (!Number.isFinite(scale)) {
    scale = 1; // a single point, or all points at the same place
  }
  const innerHeight = Math.min(
    Math.max(dy * scale, MIN_INNER_HEIGHT),
    MAX_INNER_HEIGHT,
  );
  // Center the drawing on the axis it doesn't fill.
  const offsetX = padding + (innerWidth - dx * scale) / 2;
  const offsetY = padding + (innerHeight - dy * scale) / 2;

  return {
    width,
    height: innerHeight + 2 * padding,
    points: points.map(([x, y]) => [
      offsetX + (x - minX) * scale,
      offsetY + (maxY - y) * scale,
    ]),
  };
};
