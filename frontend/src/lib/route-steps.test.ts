import { describe, expect, it } from "vitest";

import { routeSteps } from "@/lib/route-steps";

describe("routeSteps", () => {
  it("lists only the stops of a route without breaks", () => {
    expect(routeSteps({ location_ids: [5, 6, 5] })).toEqual([
      { kind: "stop", id: 5, time: null },
      { kind: "stop", id: 6, time: null },
      { kind: "stop", id: 5, time: null },
    ]);
  });

  it("puts each break after the stop it follows", () => {
    const steps = routeSteps({
      location_ids: [5, 6, 7, 5],
      arrival_times: [0, 10, 10, 90],
      breaks: [
        { start: 10, duration: 20 },
        { start: 40, duration: 5 },
      ],
    });

    expect(steps).toEqual([
      { kind: "stop", id: 5, time: 0 },
      { kind: "stop", id: 6, time: 10 },
      { kind: "stop", id: 7, time: 10 },
      { kind: "break", start: 10, end: 30 },
      { kind: "break", start: 40, end: 45 },
      { kind: "stop", id: 5, time: 90 },
    ]);
  });
});
