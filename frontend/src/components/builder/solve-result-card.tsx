import { useEffect, useId, useRef, useState } from "react";

import { CostBreakdown } from "@/components/builder/cost-breakdown";
import { Message } from "@/components/builder/message";
import { RouteFacts } from "@/components/builder/route-facts";
import { RouteMark } from "@/components/builder/route-mark";
import { RoutesPlot, StopsPlot } from "@/components/builder/routes-plot";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { costRows, formatNumber } from "@/lib/explain";
import { formatMeters, isInMeters } from "@/lib/format-meters";
import { labelsById } from "@/lib/locations";
import { projectLocations, routeColors } from "@/lib/route-plot";
import { routeSteps } from "@/lib/route-steps";
import { formatTime } from "@/lib/speed";

import type {
  DistanceMetric,
  Location,
  RoutingConfigPayload,
  SolveNoSolution,
  SolveRoute,
  SolveSuccess,
} from "@/api/schemas";
import type { TimeUnit } from "@/lib/speed";
import type { SolveState } from "@/types/builder-models";

/** The OR-Tools status when the search time ran out. */
const TIMED_OUT = 4;

const describeFailure = ({ reason, solver_status }: SolveNoSolution) => {
  if (reason) {
    return `No solution: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`;
  }
  return solver_status === TIMED_OUT
    ? "No solution found in time: either the limits are too tight for any plan, or the search needs longer. Loosen the limits, allow partial solutions, or raise the search time (up to 60 s here, longer in a downloaded script)."
    : "No solution: the plan is valid, but no routes can serve every stop within its limits. Loosen them, add vehicles, or allow partial solutions.";
};

interface StopsMapProps {
  locations: Location[];
  metric: DistanceMetric;
  /** Null for the first location. */
  depotId: number | null;
}

/** The entered locations; stands in for the route map until there are routes. */
function StopsMap({ locations, metric, depotId }: StopsMapProps) {
  const coordinates = projectLocations(locations, metric);
  return coordinates ? (
    <StopsPlot
      locations={locations}
      coordinates={coordinates}
      depotId={depotId}
    />
  ) : (
    <div className="map-grid flex h-72 flex-col items-center justify-center gap-4 border text-muted-foreground">
      <RouteMark className="h-12 stroke-1 opacity-60" />
      <p>
        {metric === "matrix"
          ? "No map for a distance matrix"
          : "Stops appear here"}
      </p>
    </div>
  );
}

interface SolveResultCardProps {
  solve: SolveState;
  stops: StopsMapProps;
  /** True when the form no longer matches the request that was solved. */
  stale?: boolean;
}

export function SolveResultCard({ solve, stops, stale }: SolveResultCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  // On narrow screens the card is below the form, off screen.
  useEffect(() => {
    const card = cardRef.current;
    if (solve.status === "idle" || !card) {
      return;
    }
    const { top } = card.getBoundingClientRect();
    if (top < 0 || top > window.innerHeight / 2) {
      card.scrollIntoView({ block: "start" });
    }
  }, [solve.status]);

  return (
    <Card ref={cardRef} className="scroll-mt-4 rounded-lg border bg-card px-5">
      <CardHeader>
        <CardTitle>
          {solve.status === "idle" ? "Map" : "Solve result"}
        </CardTitle>
      </CardHeader>
      <CardContent aria-live="polite" className="space-y-4 pb-5 text-sm">
        {solve.status === "loading" ? (
          <p className="flex items-center gap-2 text-muted-foreground">
            <RouteMark drawing /> Solving…
          </p>
        ) : null}
        {solve.status === "error" ? (
          <p className="whitespace-pre-line text-red-600">
            <span className="font-medium">Solve failed</span>
            {"\n"}
            <Message text={solve.message} />
          </p>
        ) : null}
        {solve.status === "done" ? (
          <>
            {stale ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                The configuration has changed since this solve. Solve again to
                update the routes.
              </p>
            ) : null}
            {solve.result.status === "no_solution" ? (
              <p className="text-red-600">
                <Message text={describeFailure(solve.result)} />
              </p>
            ) : null}
            {solve.result.status !== "error" &&
            solve.result.warnings.length > 0 ? (
              <ul
                aria-label="Warnings"
                className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800"
              >
                {solve.result.warnings.map((warning) => (
                  <li key={warning}>
                    <Message text={warning} />
                  </li>
                ))}
              </ul>
            ) : null}
            {solve.result.status === "success" ? (
              <SolveSuccessView
                result={solve.result}
                payload={solve.payload}
                timeUnit={solve.timeUnit}
              />
            ) : null}
            {solve.result.status === "error" ? (
              <p className="text-red-600">
                <Message
                  text={
                    solve.result.error_type === "ValueError"
                      ? solve.result.message
                      : `The solver rejected the configuration (${solve.result.error_type}): ${solve.result.message}`
                  }
                />
              </p>
            ) : null}
          </>
        ) : null}
        {solve.status === "done" && solve.result.status === "success" ? null : (
          <StopsMap {...stops} />
        )}
        {(solve.status === "error" ||
          (solve.status === "done" && solve.result.status === "error")) &&
        solve.operationId ? (
          <p className="text-xs text-muted-foreground">
            Operation ID: <code>{solve.operationId}</code>
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** The road server's rules ask for these links. */
function RoadCredits() {
  return (
    <p className="text-xs text-muted-foreground [&>a]:underline">
      Roads ©{" "}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
      >
        OpenStreetMap contributors
      </a>
      , routes by{" "}
      <a href="https://project-osrm.org/" target="_blank" rel="noreferrer">
        OSRM
      </a>
      . Something wrong?{" "}
      <a
        href="https://www.openstreetmap.org/fixthemap"
        target="_blank"
        rel="noreferrer"
      >
        Fix the map
      </a>
    </p>
  );
}

interface RouteStopsProps {
  route: SolveRoute;
  label: (locationId: number) => string;
  timeUnit: TimeUnit | null;
}

/** The stops and breaks in order, each with its time underneath. */
function RouteStops({ route, label, timeUnit }: RouteStopsProps) {
  return (
    <ol className="flex flex-wrap gap-y-1.5 font-mono text-xs">
      {routeSteps(route).map((step, position, steps) => (
        <li key={position} className="flex">
          {step.kind === "break" ? (
            <span className="text-muted-foreground">
              Break
              <span className="block">
                {step.start}–{formatTime(step.end, timeUnit)}
              </span>
            </span>
          ) : (
            <span>
              {label(step.id)}
              {step.time === null ? null : (
                <span className="block text-muted-foreground">
                  {formatTime(step.time, timeUnit)}
                </span>
              )}
            </span>
          )}
          {position < steps.length - 1 ? (
            <span aria-hidden="true" className="px-1.5 text-muted-foreground">
              →
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function SolveSuccessView({
  result,
  payload,
  timeUnit,
}: {
  result: SolveSuccess;
  payload: RoutingConfigPayload;
  timeUnit: TimeUnit | null;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const metric = payload.distance_metric ?? "euclidean";
  const coordinates = projectLocations(payload.locations, metric);
  const label = labelsById(payload.locations);
  const colors = routeColors(result.routes);
  const used = result.routes.filter((route) => route.used);
  const dropped = result.dropped_location_ids;

  const inKm = isInMeters(metric); // times the scale
  const formatDistance = (distance: number) =>
    inKm
      ? formatMeters(distance / (payload.distance_scale ?? 1))
      : formatNumber(distance);

  const costs = costRows({ result, payload, timeUnit });
  const costsId = useId();
  const [showsCosts, setShowsCosts] = useState(false);
  const objective = formatNumber(result.objective);

  const metrics = [
    {
      label: "Objective",
      value:
        costs.length > 1 ? (
          <button
            type="button"
            aria-label={`${objective}, show what it adds up`}
            aria-expanded={showsCosts}
            aria-controls={costsId}
            className="cursor-pointer underline decoration-1 underline-offset-4 hover:text-primary"
            onClick={() => {
              setShowsCosts(!showsCosts);
            }}
          >
            {objective}
          </button>
        ) : (
          objective
        ),
    },
    { label: "Total distance", value: formatDistance(result.total_distance) },
    {
      label: "Vehicles used",
      value: `${used.length.toString()} / ${result.routes.length.toString()}`,
    },
    { label: "Dropped", value: dropped.length.toString() },
  ];

  return (
    <div className="space-y-4">
      {coordinates ? (
        <RoutesPlot
          locations={payload.locations}
          coordinates={coordinates}
          result={result}
          colors={colors}
          highlighted={hovered ?? pinned}
        />
      ) : (
        <p className="text-muted-foreground">
          A distance matrix has no coordinates, so there is no map; the routes
          are listed below.
        </p>
      )}

      {metric === "roads" ? <RoadCredits /> : null}

      <dl className="grid grid-cols-2 gap-3 @md:grid-cols-4">
        {metrics.map((item) => (
          <div key={item.label}>
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className="font-mono text-lg">{item.value}</dd>
          </div>
        ))}
      </dl>

      {dropped.length > 0 ? (
        <p>
          <span className="text-muted-foreground">Dropped:</span>{" "}
          {dropped.map(label).join(", ")}
        </p>
      ) : null}

      {showsCosts ? <CostBreakdown id={costsId} rows={costs} /> : null}

      {used.length > 0 ? (
        <ul aria-label="Routes" className="-mx-5 -mb-5">
          {used.map((route) => (
            <li
              key={route.vehicle_index}
              className="border-t px-5 py-3 last:rounded-b-lg hover:bg-muted/60"
              onMouseEnter={() => {
                setHovered(route.vehicle_index);
              }}
              onMouseLeave={() => {
                setHovered(null);
              }}
            >
              <div className="mb-1.5 flex items-baseline justify-between gap-4">
                <button
                  type="button"
                  aria-label={`Highlight vehicle ${route.vehicle_id.toString()}`}
                  aria-pressed={pinned === route.vehicle_index}
                  className="flex cursor-pointer items-center gap-2 font-medium aria-pressed:underline"
                  onClick={() => {
                    setPinned(
                      pinned === route.vehicle_index
                        ? null
                        : route.vehicle_index,
                    );
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: colors.get(route.vehicle_index) }}
                  />
                  Vehicle {route.vehicle_id}
                </button>
                <span className="font-mono whitespace-nowrap">
                  {formatDistance(route.distance)}
                </span>
              </div>
              <RouteStops route={route} label={label} timeUnit={timeUnit} />
              <RouteFacts
                route={route}
                payload={payload}
                timeUnit={timeUnit}
                formatDistance={formatDistance}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">No vehicle left its start.</p>
      )}
    </div>
  );
}
