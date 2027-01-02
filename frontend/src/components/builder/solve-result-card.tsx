import { useEffect, useRef, useState } from "react";

import { Message } from "@/components/builder/message";
import { RouteMark } from "@/components/builder/route-mark";
import { RoutesPlot, StopsPlot } from "@/components/builder/routes-plot";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMeters, isInMeters } from "@/lib/format-meters";
import { labelsById } from "@/lib/locations";
import { projectLocations, routeColors } from "@/lib/route-plot";
import { routeSteps } from "@/lib/route-steps";
import { formatTime } from "@/lib/speed";

import type {
  DistanceMetric,
  Location,
  RoutingConfigPayload,
  SolveRoute,
  SolveSuccess,
} from "@/api/schemas";
import type { TimeUnit } from "@/lib/speed";
import type { SolveState } from "@/types/builder-models";

/** The OR-Tools status when the search time ran out. */
const TIMED_OUT = 4;

const DISTANCE_NOTES: Record<DistanceMetric, string> = {
  euclidean: "Distances are scaled and rounded.",
  haversine: "Distances are straight lines, so roads are longer.",
  roads: "Distances and times are by road, without traffic.",
  matrix: "Distances are scaled and rounded.",
};

const formatNumber = (value: number) => value.toLocaleString("en-US");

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
                {solve.result.solver_status === TIMED_OUT
                  ? "No solution yet: the plan is valid, but the solver needs more time. Raise the search time (up to 60 s here, longer in a downloaded script), try another first solution strategy, or loosen the limits."
                  : "No solution: the plan is valid, but no routes can serve every stop within its limits. Loosen them, add vehicles, or allow partial solutions."}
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
        {(solve.status === "done" || solve.status === "error") &&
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
      {routeSteps(route).map((step, position) => (
        <li key={position} className="flex">
          {position > 0 ? (
            <span aria-hidden="true" className="px-1.5 text-muted-foreground">
              →
            </span>
          ) : null}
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
  const unused = result.routes.filter((route) => !route.used);

  const inKm = isInMeters(metric); // times the scale
  const formatDistance = (distance: number) =>
    inKm
      ? formatMeters(distance / (payload.distance_scale ?? 1))
      : formatNumber(distance);

  const metrics = [
    { label: "Objective", value: formatNumber(result.objective) },
    { label: "Total distance", value: formatDistance(result.total_distance) },
    {
      label: "Vehicles used",
      value: `${used.length.toString()} / ${result.routes.length.toString()}`,
    },
    { label: "Dropped", value: result.dropped_location_ids.length.toString() },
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

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {metrics.map((item) => (
          <div key={item.label}>
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className="font-mono text-lg">{item.value}</dd>
          </div>
        ))}
      </dl>

      {used.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Routes per vehicle</caption>
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Vehicle
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Route
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Distance
                </th>
              </tr>
            </thead>
            <tbody>
              {used.map((route) => (
                <tr
                  key={route.vehicle_index}
                  className="border-b align-top hover:bg-muted/60"
                  onMouseEnter={() => {
                    setHovered(route.vehicle_index);
                  }}
                  onMouseLeave={() => {
                    setHovered(null);
                  }}
                >
                  <th scope="row" className="py-2 pr-3 font-medium">
                    <button
                      type="button"
                      aria-label={`Highlight vehicle ${route.vehicle_id.toString()}`}
                      aria-pressed={pinned === route.vehicle_index}
                      className="flex cursor-pointer items-center gap-2 whitespace-nowrap aria-pressed:underline"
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
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{
                          backgroundColor: colors.get(route.vehicle_index),
                        }}
                      />
                      {route.vehicle_id}
                    </button>
                  </th>
                  <td className="py-2 pr-3">
                    <RouteStops
                      route={route}
                      label={label}
                      timeUnit={timeUnit}
                    />
                    {route.overtime ? (
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        Overtime: {formatTime(route.overtime, timeUnit)}
                      </p>
                    ) : null}
                  </td>
                  <td className="py-2 text-right font-mono whitespace-nowrap">
                    {formatDistance(route.distance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-muted-foreground">No vehicle left its start.</p>
      )}

      <div className="space-y-1 text-muted-foreground">
        <p>
          Dropped locations:{" "}
          {result.dropped_location_ids.length > 0
            ? result.dropped_location_ids.map(label).join(", ")
            : "none"}
        </p>
        {unused.length > 0 ? (
          <p>
            Unused vehicles:{" "}
            {unused.map((route) => route.vehicle_id).join(", ")}
          </p>
        ) : null}
        {used.some((route) => route.arrival_times) ? (
          <p className="text-xs text-muted-foreground">
            The time under a stop is when the vehicle starts there, after any
            wait, counted from 0
            {timeUnit ? "" : " in the time units of your data"}.
          </p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          {DISTANCE_NOTES[metric]} Search time is capped on the server.
        </p>
      </div>
    </div>
  );
}
