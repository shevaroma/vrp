import { limitFacts, routeTime, timeFacts } from "@/lib/explain";
import { formatTime } from "@/lib/speed";

import type { RoutingConfigPayload, SolveRoute } from "@/api/schemas";
import type { RouteFact } from "@/lib/explain";
import type { TimeUnit } from "@/lib/speed";

interface FactListProps {
  title: string;
  facts: RouteFact[];
}

function FactList({ title, facts }: FactListProps) {
  return (
    <div>
      <p className="font-medium text-foreground">{title}</p>
      <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1">
        {facts.map(({ label, value, share }) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd
              aria-hidden="true"
              className="h-1.5 max-w-40 min-w-8 rounded-full bg-foreground/10"
            >
              {share === null ? null : (
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${(share * 100).toString()}%` }}
                />
              )}
            </dd>
            <dd className="text-right font-mono">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

interface RouteFactsProps {
  route: SolveRoute;
  payload: RoutingConfigPayload;
  timeUnit: TimeUnit | null;
  formatDistance: (distance: number) => string;
}

/** One line about a route's load and time, which opens into the details. */
export function RouteFacts({
  route,
  payload,
  timeUnit,
  formatDistance,
}: RouteFactsProps) {
  const limits = limitFacts(route, { payload, timeUnit }, formatDistance);
  const times = timeFacts(route, timeUnit);
  const time = routeTime(route);
  const hasTimeLimit = route.limits.some(
    ({ name }) => name === "max_route_time",
  );
  const extras: [string, number | null | undefined][] = [
    ["Time", hasTimeLimit ? null : time],
    ["Waiting", route.time_use?.waiting],
    ["Overtime", route.overtime],
    ["Late", route.late],
  ];
  const line = [
    ...limits.map(({ label, value }) => `${label} ${value}`),
    ...extras.flatMap(([label, value]) =>
      value ? [`${label} ${formatTime(value, timeUnit)}`] : [],
    ),
  ].join(" · ");
  if (!line) {
    return null;
  }
  // A single limit is said in full by the line.
  if (times.length === 0 && limits.length < 2) {
    return <p className="mt-1.5 text-xs text-muted-foreground">{line}</p>;
  }
  return (
    <details className="mt-1.5 text-xs text-muted-foreground">
      <summary className="cursor-pointer">{line}</summary>
      <div className="mt-2 max-w-xs space-y-2">
        {limits.length > 0 ? (
          <FactList title="Used of its limits" facts={limits} />
        ) : null}
        {times.length > 0 ? (
          <FactList title="Where the time goes" facts={times} />
        ) : null}
      </div>
    </details>
  );
}
