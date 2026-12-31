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

/** Longitude/latitude to a plane, true to scale around the locations. */
const projection = (locations: Location[]) => {
  const meanLat =
    locations.reduce((sum, { y }) => sum + (y ?? 0), 0) / locations.length;
  const k = Math.cos((meanLat * Math.PI) / 180);
  return ([lon, lat]: Point): Point => [lon * k, lat];
};

/** Plane coordinates (y up) per location, or null; longitude/latitude is projected equirectangularly. */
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
  return metric === "euclidean" ? coords : coords.map(projection(locations));
};

export interface PlotView {
  width: number;
  height: number;
  /** SVG coordinates (y down), in location order. */
  points: Point[];
  /** The same for any other point. */
  toView: (point: Point) => Point;
}

interface FitOptions {
  /** Points to keep in view as well. */
  around?: Point[];
  width?: number;
  padding?: number;
}

const MIN_INNER_HEIGHT = 160;
const MAX_INNER_HEIGHT = 440;

/** Scales points uniformly into a `width`-wide SVG box, flipping y so up is up. */
export const fitToView = (
  points: Point[],
  {
    around = [],
    width = 480, // narrower than the panel, so labels stay readable once scaled
    padding = 24,
  }: FitOptions = {},
): PlotView => {
  // Not Math.min(...xs): roads can have too many points for one call.
  let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of [...points, ...around]) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const dx = maxX - minX;
  const dy = maxY - minY;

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

  const toView = ([x, y]: Point): Point => [
    offsetX + (x - minX) * scale,
    offsetY + (maxY - y) * scale,
  ];
  return {
    width,
    height: innerHeight + 2 * padding,
    points: points.map(toView),
    toView,
  };
};

/** Shorter gaps are hidden under the stop's mark. */
const MIN_GAP = 8;

export interface RouteLine {
  /** Along the roads if they are known, otherwise straight. */
  line: Point[];
  /** From stops off the road to where the vehicle stops for them. */
  gaps: [Point, Point][];
}

/** The view with every route in it; `lines` are in the order of `routes`. */
export const plotRoutes = (
  locations: Location[],
  coordinates: Point[],
  routes: Pick<SolveRoute, "location_ids" | "path">[],
  options?: Omit<FitOptions, "around">,
): PlotView & { lines: RouteLine[] } => {
  const roads = routes.map(({ path }) =>
    (path ?? []).map((leg) => leg.map(projection(locations))),
  );
  const view = fitToView(coordinates, { ...options, around: roads.flat(2) });
  const at = new Map(locations.map(({ id }, i) => [id, view.points[i]]));

  const lines = routes.map(({ location_ids }, i): RouteLine => {
    const stops = location_ids.map((id): Point => at.get(id) ?? [0, 0]);
    const legs = roads[i].map((leg) => leg.map(view.toView));
    const end = legs.at(-1)?.at(-1);
    if (!end) {
      return { line: stops, gaps: [] };
    }
    return {
      line: legs.flat(),
      gaps: stops
        .map((stop, n): [Point, Point] => [stop, legs[n]?.[0] ?? end])
        .filter(
          ([[x1, y1], [x2, y2]]) => Math.hypot(x1 - x2, y1 - y2) > MIN_GAP,
        ),
    };
  });
  return { ...view, lines };
};
