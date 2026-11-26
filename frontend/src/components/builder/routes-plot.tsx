import { fitToView, type Point } from "@/lib/route-plot";

import type { SolveSuccess } from "@/api/schemas";

const DEPOT_COLOR = "#18181b";
const DROPPED_COLOR = "#dc2626";
const UNSERVED_COLOR = "#a1a1aa";
const MAX_LABELED_POINTS = 60;

const plural = (count: number, noun: string) =>
  `${count.toString()} ${noun}${count === 1 ? "" : "s"}`;

interface RoutesPlotProps {
  /** Plane coordinates per location, from `projectLocations`. */
  coordinates: Point[];
  result: SolveSuccess;
  colors: Map<number, string>;
}

/** Locations as points and one polyline per used vehicle; depots are squares, dropped nodes crosses. */
export function RoutesPlot({ coordinates, result, colors }: RoutesPlotProps) {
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
  const showLabels = view.points.length <= MAX_LABELED_POINTS;

  return (
    <figure className="space-y-2">
      <svg
        viewBox={`0 0 ${view.width.toString()} ${view.height.toFixed(0)}`}
        role="img"
        aria-label={`Route map: ${plural(usedRoutes.length, "route")} over ${plural(view.points.length, "location")}`}
        className="h-auto w-full rounded-xl border bg-white"
      >
        {usedRoutes.map((route) => (
          <polyline
            key={route.vehicle_index}
            points={route.nodes.map((node) => at(node).join(",")).join(" ")}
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
          let mark;
          if (depots.has(node)) {
            mark = (
              <rect
                x={x - 6}
                y={y - 6}
                width={12}
                height={12}
                rx={2}
                fill={DEPOT_COLOR}
                stroke="#fff"
                strokeWidth={1.5}
              >
                <title>{`${label} (depot)`}</title>
              </rect>
            );
          } else if (dropped.has(node)) {
            mark = (
              <path
                d={`M${(x - 5).toString()} ${(y - 5).toString()}l10 10m0 -10l-10 10`}
                stroke={DROPPED_COLOR}
                strokeWidth={2.5}
                strokeLinecap="round"
              >
                <title>{`${label} (dropped)`}</title>
              </path>
            );
          } else {
            mark = (
              <circle
                cx={x}
                cy={y}
                r={radius}
                fill={visitedBy.get(node) ?? UNSERVED_COLOR}
                stroke="#fff"
                strokeWidth={1.5}
              >
                <title>{label}</title>
              </circle>
            );
          }
          return (
            <g key={node}>
              {mark}
              {showLabels ? (
                <text
                  x={x + 8}
                  y={y - 6}
                  fontSize={11}
                  fill="#52525b"
                  aria-hidden="true"
                >
                  {node}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600">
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
