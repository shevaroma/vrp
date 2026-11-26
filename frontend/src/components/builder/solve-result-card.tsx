import { LoaderCircle, Route } from "lucide-react";

import { RoutesPlot } from "@/components/builder/routes-plot";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { projectLocations, routeColors } from "@/lib/route-plot";

import type { RoutingConfigPayload, SolveSuccess } from "@/api/schemas";
import type { SolveState } from "@/types/builder-models";

// OR-Tools RoutingSearchStatus values the solver reports with `no_solution`.
const ROUTING_STATUS: Record<number, string> = {
  0: "the solver did not run",
  3: "no solution was found",
  4: "the time limit ran out before a first solution was found",
  5: "the model is invalid",
  6: "the model is infeasible",
};

const formatNumber = (value: number) => value.toLocaleString("en-US");

interface SolveResultCardProps {
  solve: Exclude<SolveState, { status: "idle" }>;
  /** True when the form no longer matches the request that was solved. */
  stale?: boolean;
}

export function SolveResultCard({ solve, stale }: SolveResultCardProps) {
  return (
    <Card aria-live="polite">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Route className="h-4 w-4" /> Solve result
        </CardTitle>
        <CardDescription>
          The generated script, run on the server with its time limit capped.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {solve.status === "loading" ? (
          <p className="flex items-center gap-2 text-zinc-600">
            <LoaderCircle className="h-4 w-4 animate-spin" /> Solving…
          </p>
        ) : null}
        {solve.status === "error" ? (
          <p className="whitespace-pre-line text-red-600">
            Solve failed: {solve.message}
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
            {solve.result.status === "success" ? (
              <SolveSuccessView result={solve.result} payload={solve.payload} />
            ) : null}
            {solve.result.status === "no_solution" ? (
              <p className="text-red-600">
                No solution:{" "}
                {ROUTING_STATUS[solve.result.solver_status] ??
                  "no solution was found"}{" "}
                (OR-Tools status {solve.result.solver_status}). Relax the
                constraints, add vehicles, or allow partial solutions.
              </p>
            ) : null}
            {solve.result.status === "error" ? (
              <p className="text-red-600">
                The solver rejected the configuration: {solve.result.error_type}
                : {solve.result.message}
              </p>
            ) : null}
          </>
        ) : null}
        {solve.status !== "loading" && solve.operationId ? (
          <p className="text-xs text-zinc-500">
            Operation ID: <code>{solve.operationId}</code>
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function SolveSuccessView({
  result,
  payload,
}: {
  result: SolveSuccess;
  payload: RoutingConfigPayload;
}) {
  const metric = payload.distance_metric ?? "euclidean";
  const coordinates = projectLocations(payload.locations, metric);
  const colors = routeColors(result.routes);
  const used = result.routes.filter((route) => route.used);
  const unused = result.routes.filter((route) => !route.used);

  const metrics = [
    { label: "Objective", value: formatNumber(result.objective) },
    { label: "Total distance", value: formatNumber(result.total_distance) },
    {
      label: "Vehicles used",
      value: `${used.length.toString()} / ${result.routes.length.toString()}`,
    },
    { label: "Dropped", value: result.dropped_nodes.length.toString() },
  ];

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
        {metrics.map((item) => (
          <div key={item.label} className="rounded-lg border bg-zinc-50 py-2">
            <dt className="text-[11px] uppercase text-zinc-500">
              {item.label}
            </dt>
            <dd className="text-lg font-semibold text-zinc-900">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>

      {coordinates ? (
        <RoutesPlot coordinates={coordinates} result={result} colors={colors} />
      ) : (
        <p className="text-zinc-600">
          A distance matrix has no coordinates, so there is no map; the routes
          are listed below.
        </p>
      )}

      {used.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Routes per vehicle</caption>
            <thead className="text-xs uppercase text-zinc-500">
              <tr className="border-b">
                <th scope="col" className="py-2 pr-3 font-medium">
                  Vehicle
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Route (location indices)
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Distance
                </th>
              </tr>
            </thead>
            <tbody>
              {used.map((route) => (
                <tr key={route.vehicle_index} className="border-b align-top">
                  <th scope="row" className="py-2 pr-3 font-medium">
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <span
                        aria-hidden="true"
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{
                          backgroundColor: colors.get(route.vehicle_index),
                        }}
                      />
                      {route.vehicle_id}
                    </span>
                  </th>
                  <td className="py-2 pr-3">
                    <p className="font-mono text-xs">
                      {route.nodes.join(" → ")}
                    </p>
                    {route.arrival_times ? (
                      <p className="font-mono text-xs text-zinc-500">
                        arrivals: {route.arrival_times.join(", ")}
                      </p>
                    ) : null}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {formatNumber(route.distance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-zinc-600">No vehicle left its start node.</p>
      )}

      <div className="space-y-1 text-zinc-600">
        <p>
          Dropped locations:{" "}
          {result.dropped_nodes.length > 0
            ? result.dropped_nodes.join(", ")
            : "none"}
        </p>
        {unused.length > 0 ? (
          <p>
            Unused vehicles:{" "}
            {unused.map((route) => route.vehicle_id).join(", ")}
          </p>
        ) : null}
        <p className="text-xs text-zinc-500">
          Distances are in solver units: euclidean and haversine distances
          (meters) are multiplied by the distance scale and rounded.
        </p>
      </div>
    </div>
  );
}
