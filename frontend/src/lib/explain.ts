import { formatTime } from "@/lib/speed";

import type {
  RoutingConfigPayload,
  SolveRoute,
  SolveSuccess,
} from "@/api/schemas";
import type { TimeUnit } from "@/lib/speed";

type CostPart = NonNullable<SolveSuccess["costs"]>[number];
type CostName = CostPart["name"];

/** The goals as the sliders call them, and what else has a price. */
const COST_LABELS: Record<CostName, string> = {
  distance: "Distance",
  vehicles_used: "Vehicles used",
  fixed_costs: "Fixed costs",
  total_time: "Total route time",
  overtime: "Overtime",
  tardiness: "Late arrivals",
  resource_usage: "Resource usage",
  minimize_max_route: "Longest route",
  penalties: "Dropped stops",
};

export const formatNumber = (value: number) => value.toLocaleString("en-US");

/** What a plan was solved with, to explain its result. */
export interface Explained {
  result: SolveSuccess;
  payload: RoutingConfigPayload;
  timeUnit: TimeUnit | null;
}

/** One unit of the solver's distances is a meter. */
const countsMeters = ({
  distance_metric,
  distance_scale,
}: RoutingConfigPayload) =>
  (distance_metric === "haversine" || distance_metric === "roads") &&
  (distance_scale ?? 1) === 1;

const weightOf = ({ objective }: RoutingConfigPayload, name: CostName) => {
  const weights: Partial<Record<CostName, number | null>> =
    objective?.weights ?? {};
  const isUnset = !Object.values(weights).some(Boolean);
  return weights[name] ?? (name === "distance" && isUnset ? 1 : 0);
};

const describeAmount = (
  { measure, amount }: CostPart,
  { payload, timeUnit }: Explained,
) => {
  if (measure === "time") {
    return formatTime(amount, timeUnit);
  }
  return measure === "distance" && countsMeters(payload)
    ? `${formatNumber(amount)} m`
    : formatNumber(amount);
};

export interface CostRow {
  label: string;
  /** How the cost comes about, such as `34 × 10`, unless it only repeats it. */
  detail: string | null;
  cost: number;
}

/** The parts of the objective, in the units of the objective. */
export const costRows = (plan: Explained): CostRow[] =>
  (plan.result.costs ?? []).map((part) => {
    const amount = describeAmount(part, plan);
    // Zero for overtime and skipped stops, which have prices of their own.
    const weight = weightOf(plan.payload, part.name);
    const isProduct =
      weight !== 0 &&
      weight !== 1 &&
      Math.abs(part.amount * weight - part.cost) <= 1e-6 * (part.cost + 1);
    return {
      label: COST_LABELS[part.name],
      detail: isProduct
        ? `${amount} × ${formatNumber(weight)}`
        : part.measure === "time"
          ? amount
          : null,
      cost: part.cost,
    };
  });

export interface RouteFact {
  label: string;
  value: string;
  /** From 0 to 1, of a limit or of the route time. */
  share: number | null;
}

const toFact = (
  label: string,
  used: number,
  limit: number | null,
  format: (value: number) => string,
): RouteFact => ({
  label,
  value:
    limit === null
      ? `${format(used)}, no limit`
      : `${format(used)} of ${format(limit)}`,
  share: limit ? Math.min(used / limit, 1) : null,
});

/** How close a route gets to its limits. */
export const limitFacts = (
  route: SolveRoute,
  { payload, timeUnit }: Pick<Explained, "payload" | "timeUnit">,
  formatDistance: (distance: number) => string,
): RouteFact[] => {
  const time = (value: number) => formatTime(value, timeUnit);
  const kinds = {
    capacity: ["Load", formatNumber],
    resource: [payload.resources?.name?.trim() ?? "Resource", formatNumber],
    max_route_distance: ["Distance", formatDistance],
    max_route_time: ["Time", time],
  } as const;
  return route.limits.map(({ name, used, limit }) => {
    const [label, format] = kinds[name];
    return toFact(label, used, limit, format);
  });
};

const TIME_LABELS = {
  driving: "Driving",
  service: "At stops",
  loading: "Loading",
  breaks: "Breaks",
  waiting: "Waiting",
} as const;

export const routeTime = ({ time_use }: SolveRoute): number | null =>
  time_use
    ? Object.values(time_use).reduce((sum, time) => sum + time, 0)
    : null;

/** Where a route's time goes, without what it doesn't have. */
export const timeFacts = (
  route: SolveRoute,
  timeUnit: TimeUnit | null,
): RouteFact[] => {
  const total = routeTime(route);
  const keys = Object.keys(TIME_LABELS) as (keyof typeof TIME_LABELS)[];
  return keys.flatMap((key) => {
    const time = route.time_use?.[key];
    return time && total
      ? [
          {
            label: TIME_LABELS[key],
            value: formatTime(time, timeUnit),
            share: time / total,
          },
        ]
      : [];
  });
};
