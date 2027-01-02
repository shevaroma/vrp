import { labelsById, locationLabel, locationTitle } from "@/lib/locations";
import {
  fitToView,
  plotRoutes,
  type PlotView,
  type Point,
  type RouteLine,
} from "@/lib/route-plot";

import type { Location, SolveSuccess } from "@/api/schemas";
import type { ReactNode } from "react";

const DEPOT_COLOR = "var(--foreground)";
const DROPPED_COLOR = "#dc2626";
const UNSERVED_COLOR = "var(--muted-foreground)";
const MAX_LABELED_POINTS = 60;
const MAX_LABEL_LENGTH = 16;

const plural = (count: number, noun: string) =>
  `${count.toString()} ${noun}${count === 1 ? "" : "s"}`;

function PlotFrame({
  view,
  label,
  children,
}: {
  view: PlotView;
  label: string;
  children: ReactNode;
}) {
  return (
    <svg
      viewBox={`0 0 ${view.width.toString()} ${view.height.toFixed(0)}`}
      role="img"
      aria-label={label}
      className="map-grid h-auto max-h-[52vh] w-full border"
    >
      {children}
    </svg>
  );
}

function DepotMark({ at: [x, y], label }: { at: Point; label: string }) {
  return (
    <rect
      x={x - 6}
      y={y - 6}
      width={12}
      height={12}
      rx={2}
      fill={DEPOT_COLOR}
      stroke="var(--card)"
      strokeWidth={1.5}
    >
      <title>{`${label} (depot)`}</title>
    </rect>
  );
}

const shorten = (label: string) =>
  label.length > MAX_LABEL_LENGTH
    ? `${label.slice(0, MAX_LABEL_LENGTH - 1).trimEnd()}…`
    : label;

/** Location names or ids, outlined so they stay readable over routes. */
function PointLabels({
  view: { points, width },
  locations,
  only,
}: {
  view: PlotView;
  locations: Location[];
  /** Location ids to label; all by default. */
  only?: ReadonlySet<number>;
}) {
  if (points.length > MAX_LABELED_POINTS) {
    return null;
  }
  return locations.map((location, node) => {
    const [x, y] = points[node] ?? [0, 0];
    const isNearRightEdge = x > width * 0.75;
    return only && !only.has(location.id) ? null : (
      <text
        key={node}
        x={isNearRightEdge ? x - 8 : x + 8}
        y={y - 6}
        textAnchor={isNearRightEdge ? "end" : "start"}
        fill="var(--foreground)"
        stroke="var(--card)"
        strokeWidth={3}
        paintOrder="stroke"
        className="font-mono text-[20px] @sm:text-[16px] @md:text-[13px] @lg:text-[11px]"
        aria-hidden="true"
      >
        {shorten(locationLabel(location))}
      </text>
    );
  });
}

/** Locations before a solve; one path for all of them, as it redraws while typing. */
export function StopsPlot({
  locations,
  coordinates,
  depotId,
}: {
  locations: Location[];
  coordinates: Point[];
  /** Null for the first location. */
  depotId: number | null;
}) {
  const view = fitToView(coordinates);
  const depot = locations.find(({ id }) => depotId === null || id === depotId);
  return (
    <PlotFrame
      view={view}
      label={`Stop map: ${plural(view.points.length, "location")}`}
    >
      <path
        d={view.points.map((point) => `M${point.join(" ")}h0`).join("")}
        stroke="var(--primary)"
        strokeWidth={view.points.length > 200 ? 5 : 8}
        strokeLinecap="round"
      />
      {depot ? (
        <DepotMark
          at={view.points[locations.indexOf(depot)] ?? [0, 0]}
          label={locationTitle(depot)}
        />
      ) : null}
      <PointLabels view={view} locations={locations} />
    </PlotFrame>
  );
}

const joined = (points: Point[]) =>
  points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/** A route, with dots from its stops off the road to where the vehicle stops. */
function RouteLines({
  line,
  gaps,
  color,
  strokeWidth,
  opacity,
  title,
}: RouteLine & {
  color?: string;
  strokeWidth: number;
  opacity?: number;
  title?: string;
}) {
  return (
    <g
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
      strokeLinecap="round"
      opacity={opacity}
    >
      <polyline points={joined(line)}>
        {title ? <title>{title}</title> : null}
      </polyline>
      {gaps.length > 0 ? (
        <path
          d={gaps.map((gap) => `M${joined(gap)}`).join("")}
          strokeDasharray="0 5"
        />
      ) : null}
    </g>
  );
}

interface RoutesPlotProps {
  locations: Location[];
  /** Plane coordinates per location, from `projectLocations`. */
  coordinates: Point[];
  result: SolveSuccess;
  colors: Map<number, string>;
  /** vehicle_index of the route to bring forward; the others fade. */
  highlighted?: number | null;
}

/** Locations as points and one line per used vehicle, along the roads if known; depots are squares, dropped nodes crosses. */
export function RoutesPlot({
  locations,
  coordinates,
  result,
  colors,
  highlighted,
}: RoutesPlotProps) {
  const usedRoutes = result.routes.filter((route) => route.used);
  const view = plotRoutes(locations, coordinates, usedRoutes);
  const hasGaps = view.lines.some(({ gaps }) => gaps.length > 0);
  const label = labelsById(locations);
  const nodeOf = new Map(locations.map(({ id }, node) => [id, node]));
  const at = (id: number): Point => view.points[nodeOf.get(id) ?? -1] ?? [0, 0];

  const depots = new Set(
    result.routes.flatMap((route) => [
      route.location_ids[0],
      route.location_ids.at(-1),
    ]),
  );
  const dropped = new Set(result.dropped_location_ids);
  const visitedBy = new Map<number, string>();
  for (const route of result.routes) {
    const color = colors.get(route.vehicle_index);
    if (color) {
      route.location_ids.slice(1, -1).forEach((id) => visitedBy.set(id, color));
    }
  }
  const radius = view.points.length > 200 ? 2.5 : 4;
  const front = usedRoutes.find((route) => route.vehicle_index === highlighted);

  return (
    <figure className="space-y-2">
      <PlotFrame
        view={view}
        label={`Route map: ${plural(usedRoutes.length, "route")} over ${plural(view.points.length, "location")}`}
      >
        <g className="transition-opacity" opacity={front ? 0.2 : 1}>
          {usedRoutes.map((route, i) => (
            <RouteLines
              key={route.vehicle_index}
              {...view.lines[i]}
              color={colors.get(route.vehicle_index)}
              strokeWidth={2.5}
              opacity={0.85}
              title={`Vehicle ${route.vehicle_id.toString()}: ${route.location_ids.map(label).join(" → ")}`}
            />
          ))}
          {locations.map((location, node) => {
            const [x, y] = view.points[node] ?? [0, 0];
            const title = locationTitle(location);
            if (depots.has(location.id)) {
              return <DepotMark key={node} at={[x, y]} label={title} />;
            }
            if (dropped.has(location.id)) {
              return (
                <path
                  key={node}
                  d={`M${(x - 5).toString()} ${(y - 5).toString()}l10 10m0 -10l-10 10`}
                  stroke={DROPPED_COLOR}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                >
                  <title>{`${title} (dropped)`}</title>
                </path>
              );
            }
            return (
              <circle
                key={node}
                cx={x}
                cy={y}
                r={radius}
                fill={visitedBy.get(location.id) ?? UNSERVED_COLOR}
                stroke="var(--card)"
                strokeWidth={1.5}
              >
                <title>{title}</title>
              </circle>
            );
          })}
          <PointLabels view={view} locations={locations} />
        </g>
        {front ? (
          <g pointerEvents="none">
            <RouteLines
              {...view.lines[usedRoutes.indexOf(front)]}
              color={colors.get(front.vehicle_index)}
              strokeWidth={3.5}
            />
            {front.location_ids.map((id, stop) => {
              const [x, y] = at(id);
              return depots.has(id) ? (
                <DepotMark key={stop} at={[x, y]} label={label(id)} />
              ) : (
                <circle
                  key={stop}
                  cx={x}
                  cy={y}
                  r={radius + 1}
                  fill={colors.get(front.vehicle_index)}
                  stroke="var(--card)"
                  strokeWidth={1.5}
                />
              );
            })}
            <PointLabels
              view={view}
              locations={locations}
              only={new Set(front.location_ids)}
            />
          </g>
        ) : null}
      </PlotFrame>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block h-2.5 w-2.5 rounded-[2px]"
            style={{ backgroundColor: DEPOT_COLOR }}
          />
          Depot
        </span>
        {dropped.size > 0 ? (
          <span className="flex items-center gap-1.5">
            <span className="font-bold" style={{ color: DROPPED_COLOR }}>
              ✕
            </span>
            Dropped
          </span>
        ) : null}
        {usedRoutes.map((route) => (
          <span key={route.vehicle_index} className="flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4"
              style={{ backgroundColor: colors.get(route.vehicle_index) }}
            />
            Vehicle {route.vehicle_id}
          </span>
        ))}
        {hasGaps ? (
          <span className="flex items-center gap-1.5">
            <svg viewBox="0 0 16 4" className="h-1 w-4" aria-hidden="true">
              <path
                d="M2 2h13"
                stroke="currentColor"
                strokeWidth={3}
                strokeLinecap="round"
                strokeDasharray="0 6"
              />
            </svg>
            Off the road, not counted
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}
