// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SolveResultCard } from "@/components/builder/solve-result-card";

import type {
  RoutingConfigPayload,
  SolveResult,
  SolveSuccess,
} from "@/api/schemas";
import type { TimeUnit } from "@/lib/speed";

const LOCATIONS = [
  { id: 100, name: "Warehouse", x: 0, y: 0 },
  { id: 0, name: "Anna", x: 10, y: 0 },
  { id: 1, x: 10, y: 10 },
  { id: 2, name: "The customer with a long name", x: 0, y: 10 },
];

const STOPS = {
  locations: LOCATIONS,
  metric: "euclidean",
  depotId: 100,
} as const;

const SUCCESS: SolveSuccess = {
  status: "success",
  objective: 12345,
  total_distance: 34,
  routes: [
    {
      vehicle_id: 7,
      vehicle_index: 0,
      used: true,
      location_ids: [100, 0, 1, 100],
      distance: 34,
      arrival_times: [0, 10, 20, 34],
      breaks: [],
      limits: [],
    },
    {
      vehicle_id: 8,
      vehicle_index: 1,
      used: false,
      location_ids: [100, 100],
      distance: 0,
      breaks: [],
      limits: [],
    },
  ],
  dropped_location_ids: [2],
  warnings: [],
};

/** Tooltips of the map's marks (`<title>` children of SVG shapes). */
const svgTitles = () =>
  Array.from(document.querySelectorAll("svg title"), (el) => el.textContent);

const renderDone = (
  result: SolveResult,
  payload: Partial<RoutingConfigPayload> = {},
  stale = false,
  timeUnit: TimeUnit | null = null,
) =>
  render(
    <SolveResultCard
      solve={{
        status: "done",
        result,
        payload: {
          locations: LOCATIONS,
          vehicles: [{ id: 7 }, { id: 8 }],
          ...payload,
        },
        timeUnit,
        json: "",
        operationId: "op-1",
      }}
      stops={STOPS}
      stale={stale}
    />,
  );

/** The only route that is used. */
const routeRow = () =>
  screen.getByRole("list", { name: "Routes" }).firstElementChild as HTMLElement;

const stopsOf = (route: HTMLElement) =>
  within(route)
    .getAllByRole("listitem")
    .map((stop) => stop.textContent);

describe("SolveResultCard", () => {
  it("shows breaks between the stops", () => {
    const [route, unused] = SUCCESS.routes;
    const breaks = [{ start: 12, duration: 5 }];
    renderDone(
      { ...SUCCESS, routes: [{ ...route, breaks }, unused] },
      {},
      false,
      "minutes",
    );

    expect(stopsOf(routeRow())).toEqual([
      "Warehouse0 min→",
      "Anna10 min→",
      "Break12–17 min→",
      "120 min→",
      "Warehouse34 min",
    ]);
  });

  it("shows what the objective adds up, once it is clicked", async () => {
    const user = userEvent.setup();
    renderDone(
      {
        ...SUCCESS,
        objective: 374,
        costs: [
          { name: "distance", measure: "distance", amount: 34, cost: 34 },
          {
            name: "minimize_max_route",
            measure: "distance",
            amount: 34,
            cost: 340,
          },
        ],
      },
      { objective: { weights: { distance: 1, minimize_max_route: 10 } } },
    );
    const name = "What the objective adds up";
    expect(screen.queryByRole("list", { name })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^374/ }));
    expect(
      within(screen.getByRole("list", { name }))
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual(["Distance34", "Longest route34 × 10340"]);
  });

  it("has nothing to open if only distance counts", () => {
    renderDone({
      ...SUCCESS,
      costs: [{ name: "distance", measure: "distance", amount: 34, cost: 34 }],
    });
    expect(
      screen.queryByRole("button", { name: /adds up/ }),
    ).not.toBeInTheDocument();
  });

  it("opens a route's line into its limits and times", async () => {
    const user = userEvent.setup();
    const [route, idle] = SUCCESS.routes;
    renderDone(
      {
        ...SUCCESS,
        routes: [
          {
            ...route,
            time_use: {
              driving: 20,
              service: 10,
              loading: 0,
              breaks: 0,
              waiting: 4,
            },
            late: 3,
            limits: [
              { name: "capacity", used: 9, limit: 12 },
              { name: "max_route_time", used: 34, limit: null },
            ],
          },
          idle,
        ],
      },
      {},
      false,
      "minutes",
    );
    const line = screen.getByText(
      "Load 9 of 12 · Time 34 min, no limit · Waiting 4 min · Late 3 min",
    );
    await user.click(line);
    const details = line.parentElement as HTMLDetailsElement;
    expect(
      within(details)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["Load", "Time", "Driving", "At stops", "Waiting"]);
  });

  it("shows overtime under its route", () => {
    const [route, unused] = SUCCESS.routes;
    const withOvertime = (overtime: number | null) => ({
      ...SUCCESS,
      routes: [
        { ...route, overtime },
        { ...unused, overtime: 0 },
      ],
    });
    const { unmount } = renderDone(withOvertime(4), {}, false, "minutes");
    expect(screen.getByText("Overtime 4 min")).toBeInTheDocument();
    unmount();

    renderDone(withOvertime(0));
    expect(screen.queryByText(/Overtime/)).not.toBeInTheDocument();
  });

  it("shows the totals, the routes and a map of them", () => {
    renderDone(SUCCESS);

    expect(screen.getByText("12,345")).toBeInTheDocument();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByText("Dropped:").parentElement).toHaveTextContent(
      "Dropped: The customer with a long name",
    );

    expect(screen.getByRole("list", { name: "Routes" }).children).toHaveLength(
      1,
    );
    expect(routeRow()).toHaveTextContent("Vehicle 7");
    expect(stopsOf(routeRow())).toEqual([
      "Warehouse0→",
      "Anna10→",
      "120→",
      "Warehouse34",
    ]);

    expect(
      screen.getByRole("img", {
        name: "Route map: 1 route over 4 locations",
      }),
    ).toBeInTheDocument();
    const titles = svgTitles();
    expect(titles).toEqual(
      expect.arrayContaining([
        "Vehicle 7: Warehouse → Anna → 1 → Warehouse",
        "Warehouse, id 100 (depot)",
        "Anna, id 0",
        "Location 1",
        "The customer with a long name, id 2 (dropped)",
      ]),
    );
    expect(
      Array.from(document.querySelectorAll("svg text"), (el) => el.textContent),
    ).toEqual(["Warehouse", "Anna", "1", "The customer wi…"]);
    const polyline = document.querySelector("polyline");
    expect(polyline?.getAttribute("points")?.split(" ")).toHaveLength(4);
  });

  it("brings a vehicle's route forward on hover and keeps it on click", async () => {
    const user = userEvent.setup();
    renderDone(SUCCESS);
    const lines = () => document.querySelectorAll("polyline");
    const button = screen.getByRole("button", { name: "Highlight vehicle 7" });
    expect(lines()).toHaveLength(1);

    await user.hover(button);
    expect(lines()).toHaveLength(2);
    await user.unhover(button);
    expect(lines()).toHaveLength(1);

    await user.click(button);
    await user.unhover(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(lines()).toHaveLength(2);

    await user.click(button);
    await user.unhover(button);
    expect(lines()).toHaveLength(1);
  });

  it("projects haversine coordinates onto a map", () => {
    renderDone(SUCCESS, {
      distance_metric: "haversine",
      locations: [
        { id: 100, x: 24.0, y: 49.8 },
        { id: 0, x: 24.1, y: 49.8 },
        { id: 1, x: 24.1, y: 49.9 },
        { id: 2, x: 24.0, y: 49.9 },
      ],
    });

    expect(screen.getByRole("img", { name: /Route map/ })).toBeInTheDocument();
  });

  it.each([
    [1, 17505, "17.5 km"],
    [10, 175050, "17.5 km"], // the scale only adds precision
    [1, 1234, "1.23 km"],
    [10, 8504, "850 m"],
    [10, 9996, "1 km"], // 999.6 m
  ])(
    "shows real distances in meters or km (scale %i, distance %i)",
    (distance_scale, distance, text) => {
      const routes = SUCCESS.routes.map((route) =>
        route.used ? { ...route, distance } : route,
      );
      renderDone(
        { ...SUCCESS, total_distance: distance, routes },
        { distance_metric: "haversine", distance_scale },
      );

      // The total, and the route's own.
      expect(screen.getAllByText(text)).toHaveLength(2);
      expect(within(routeRow()).getByText(text)).toBeVisible();
    },
  );

  it("shows the unit of the times if it is known", () => {
    renderDone(SUCCESS, {}, false, "minutes");
    expect(routeRow()).toHaveTextContent(
      "Warehouse0 min→Anna10 min→120 min→Warehouse34 min",
    );
  });

  it("draws roads, credits their source and shows km", () => {
    const [route, unused] = SUCCESS.routes;
    const path: [number, number][][] = [
      [
        [0, 0],
        [5, 3],
        [10, 0],
      ],
      [
        [10, 0],
        [10, 7],
      ],
      [
        [10, 7],
        [0, 0],
      ],
    ];
    renderDone(
      { ...SUCCESS, routes: [{ ...route, distance: 17505, path }, unused] },
      { distance_metric: "roads" },
    );

    const line = document.querySelector("svg polyline");
    expect(line?.getAttribute("points")?.split(" ")).toHaveLength(7);
    expect(within(routeRow()).getByText("17.5 km")).toBeVisible();
    expect(
      screen.getByRole("link", { name: "OpenStreetMap contributors" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Fix the map" })).toBeVisible();
    // The road ends before stop 1, at [10, 10].
    expect(
      document.querySelectorAll("path[stroke-dasharray='0 5']"),
    ).toHaveLength(1);
    expect(screen.getByText("Off the road, not counted")).toBeVisible();
  });

  it("draws straight lines when the roads' lines are missing", () => {
    renderDone(SUCCESS, { distance_metric: "roads" });
    const line = document.querySelector("svg polyline");
    expect(line?.getAttribute("points")?.split(" ")).toHaveLength(4);
    expect(screen.queryByText(/Off the road/)).not.toBeInTheDocument();
  });

  it("lists the routes without a map for a distance matrix", () => {
    renderDone(SUCCESS, {
      distance_metric: "matrix",
      locations: LOCATIONS.map(({ id }) => ({ id })),
    });

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText(/so there is no map/)).toBeInTheDocument();
    expect(routeRow()).toHaveTextContent("1000→010→120→10034");
  });

  it("maps the entered stops before a solve", () => {
    render(<SolveResultCard solve={{ status: "idle" }} stops={STOPS} />);

    expect(
      screen.getByRole("img", { name: "Stop map: 4 locations" }),
    ).toBeInTheDocument();
    expect(svgTitles()).toEqual(["Warehouse, id 100 (depot)"]);
  });

  it.each([
    [{ ...STOPS, locations: [] }, "Stops appear here"],
    [{ ...STOPS, metric: "matrix" as const }, "No map for a distance matrix"],
  ])("shows a placeholder without coordinates", (stops, text) => {
    render(<SolveResultCard solve={{ status: "idle" }} stops={stops} />);

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it.each([
    [4, /No solution found in time/],
    [3, /the plan is valid, but no routes can serve every stop/],
  ])("explains a missing solution with status %i", (solver_status, text) => {
    renderDone({ status: "no_solution", solver_status, warnings: [] });

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says in one message why there is no solution", () => {
    renderDone({
      status: "no_solution",
      solver_status: 3,
      reason: "The stops have a `demand` of 55 together. Add vehicles.",
      warnings: [],
    });

    expect(screen.getByText(/^No solution: the stops have/)).toHaveTextContent(
      "No solution: the stops have a demand of 55 together. Add vehicles.",
    );
    expect(screen.queryByText(/the plan is valid/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "Warnings" }),
    ).not.toBeInTheDocument();
  });

  it("lists the warnings, with or without a solution", () => {
    const warnings = ["The distance scale has no effect.", "Time ran out."];
    const { unmount } = renderDone({ ...SUCCESS, warnings });
    const shown = () =>
      within(screen.getByRole("list", { name: "Warnings" }))
        .getAllByRole("listitem")
        .map((item) => item.textContent);
    expect(shown()).toEqual(warnings);

    unmount();
    renderDone({ status: "no_solution", solver_status: 3, warnings });
    expect(shown()).toEqual(warnings);
  });

  it("shows the solver's own error", () => {
    renderDone({
      status: "error",
      error_type: "ValueError",
      message: "`speed` must be above 0.",
    });

    const name = screen.getByText("speed");
    expect(name.tagName).toBe("CODE");
    expect(name.parentElement).toHaveTextContent(/^speed must be above 0\.$/);
    expect(screen.getByText("op-1")).toBeVisible();
  });

  it("warns when the configuration changed after the solve", () => {
    renderDone(SUCCESS, {}, true);

    expect(
      screen.getByText(/configuration has changed since this solve/),
    ).toBeInTheDocument();
  });

  it("shows a request error with its operation id", () => {
    render(
      <SolveResultCard
        solve={{
          status: "error",
          message: "The solver did not finish within 70 s and was stopped.",
          operationId: "op-9",
        }}
        stops={STOPS}
      />,
    );

    expect(
      screen.getByText(
        "The solver did not finish within 70 s and was stopped.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("op-9")).toBeInTheDocument();
  });
});
