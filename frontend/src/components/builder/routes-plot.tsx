import { fitToView, type PlotView, type Point } from "@/lib/route-plot";

import type { SolveRoute, SolveSuccess } from "@/api/schemas";
import type { ReactNode } from "react";

const DEPOT_COLOR = "var(--foreground)";
const DROPPED_COLOR = "#dc2626";
const UNSERVED_COLOR = "var(--muted-foreground)";
const MAX_LABELED_POINTS = 60;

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

/** Location indices, outlined so they stay readable over routes. */
function PointLabels({
  points,
  only,
}: {
  points: Point[];
  only?: ReadonlySet<number>;
}) {
  if (points.length > MAX_LABELED_POINTS) {
    return null;
  }
  return points.map(([x, y], node) =>
    only && !only.has(node) ? null : (
      <text
        key={node}
        x={x + 8}
        y={y - 6}
        fontSize={11}
        fill="var(--foreground)"
        stroke="var(--card)"
        strokeWidth={3}
        paintOrder="stroke"
        className="font-mono"
        aria-hidden="true"
      >
        {node}
      </text>
    ),
  );
}

/** Locations before a solve; one path for all of them, as it redraws while typing. */
export function StopsPlot({
  coordinates,
  depot,
}: {
  coordinates: Point[];
  depot: number;
}) {
  const view = fitToView(coordinates);
  const depotPoint = view.points.find((_, node) => node === depot);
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
      {depotPoint ? (
        <DepotMark at={depotPoint} label={`Location ${depot.toString()}`} />
      ) : null}
      <PointLabels points={view.points} />
    </PlotFrame>
  );
}

interface RoutesPlotProps {
  /** Plane coordinates per location, from `projectLocations`. */
  coordinates: Point[];
  result: SolveSuccess;
  colors: Map<number, string>;
  /** vehicle_index of the route to bring forward; the others fade. */
  highlighted?: number | null;
}

/** Locations as points and one polyline per used vehicle; depots are squares, dropped nodes crosses. */
export function RoutesPlot({
  coordinates,
  result,
  colors,
  highlighted,
}: RoutesPlotProps) {
  const view = fitToView(coordinates);
  const at = (node: number): Point => view.points[node] ?? [0, 0];

  const depots = new Set(
    result.routes.flatMap((route) => [route.nodes[0], route.nodes.at(-1)]),
  );
  const dropped = new Set(result.dropped_nodes);
  const visitedBy = new Map<number, string>();
  for (const route of result.routes) {
    const color = colors.get(route.vehicle_index);
    if (color) {
      route.nodes.slice(1, -1).forEach((node) => visitedBy.set(node, color));
    }
  }
  const usedRoutes = result.routes.filter((route) => route.used);
  const radius = view.points.length > 200 ? 2.5 : 4;
  const pathOf = (route: SolveRoute) =>
    route.nodes.map((node) => at(node).join(",")).join(" ");
  const front = usedRoutes.find((route) => route.vehicle_index === highlighted);

  return (
    <figure className="space-y-2">
      <PlotFrame
        view={view}
        label={`Route map: ${plural(usedRoutes.length, "route")} over ${plural(view.points.length, "location")}`}
      >
        <g className="transition-opacity" opacity={front ? 0.2 : 1}>
          {usedRoutes.map((route) => (
            <polyline
              key={route.vehicle_index}
              points={pathOf(route)}
              fill="none"
              stroke={colors.get(route.vehicle_index)}
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={0.85}
            >
              <title>{`Vehicle ${route.vehicle_id.toString()}: ${route.nodes.join(" → ")}`}</title>
            </polyline>
          ))}
          {view.points.map(([x, y], node) => {
            const label = `Location ${node.toString()}`;
            if (depots.has(node)) {
              return <DepotMark key={node} at={[x, y]} label={label} />;
            }
            if (dropped.has(node)) {
              return (
                <path
                  key={node}
                  d={`M${(x - 5).toString()} ${(y - 5).toString()}l10 10m0 -10l-10 10`}
                  stroke={DROPPED_COLOR}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                >
                  <title>{`${label} (dropped)`}</title>
                </path>
              );
            }
            return (
              <circle
                key={node}
                cx={x}
                cy={y}
                r={radius}
                fill={visitedBy.get(node) ?? UNSERVED_COLOR}
                stroke="var(--card)"
                strokeWidth={1.5}
              >
                <title>{label}</title>
              </circle>
            );
          })}
          <PointLabels points={view.points} />
        </g>
        {front ? (
          <g pointerEvents="none">
            <polyline
              points={pathOf(front)}
              fill="none"
              stroke={colors.get(front.vehicle_index)}
              strokeWidth={3.5}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {front.nodes.map((node, stop) => {
              const [x, y] = at(node);
              return depots.has(node) ? (
                <DepotMark
                  key={stop}
                  at={[x, y]}
                  label={`Location ${node.toString()}`}
                />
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
            <PointLabels points={view.points} only={new Set(front.nodes)} />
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
      </figcaption>
    </figure>
  );
}
