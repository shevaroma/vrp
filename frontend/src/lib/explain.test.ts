import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { zRoutingConfig, zSolveResult } from "@/api/schemas";
import { costRows, limitFacts, timeFacts } from "@/lib/explain";

import type { RoutingConfigPayload, SolveSuccess } from "@/api/schemas";
import type { Explained } from "@/lib/explain";

const GUIDE = new URL("../../../guide/", import.meta.url);
const NAMES = readdirSync(new URL("examples/", GUIDE)).map((file) =>
  file.replace(".json", ""),
);
const readJson = (path: string) =>
  JSON.parse(readFileSync(new URL(path, GUIDE), "utf8")) as unknown;
const RESULTS = readJson("results.json") as Record<string, unknown>;

/** An example of the guide with its solved routes. */
const solved = (name: string): Explained => {
  const payload = zRoutingConfig.parse(readJson(`examples/${name}.json`));
  return {
    payload,
    result: zSolveResult.parse(RESULTS[name]) as SolveSuccess,
    timeUnit: "minutes",
  };
};

const change = (
  plan: Explained,
  payload: Partial<RoutingConfigPayload>,
): Explained => ({ ...plan, payload: { ...plan.payload, ...payload } });

describe("costRows", () => {
  it.each(NAMES)("adds up to the objective in %s", (name) => {
    const plan = solved(name);
    const sum = costRows(plan).reduce((total, { cost }) => total + cost, 0);
    expect(sum).toBe(plan.result.objective);
  });

  it("shows how the shared plan costs more distance, but a shorter longest route", () => {
    expect(costRows(solved("shortest"))).toEqual([
      { label: "Distance", detail: null, cost: 58 },
    ]);
    expect(costRows(solved("balanced"))).toEqual([
      { label: "Distance", detail: null, cost: 67 },
      { label: "Longest route", detail: "34 × 10", cost: 340 },
    ]);
  });

  it("shows no weight for what has a price of its own", () => {
    expect(costRows(solved("overtime"))[1]).toEqual({
      label: "Overtime",
      detail: "7 min",
      cost: 7,
    });
  });

  it("names meters only if the solver counts in them", () => {
    const paris = change(solved("real-coordinates"), {
      objective: { weights: { distance: 2 } },
    });
    paris.result = {
      ...paris.result,
      costs: [
        { name: "distance", measure: "distance", amount: 30410, cost: 60820 },
      ],
    };
    expect(costRows(paris)[0].detail).toBe("30,410 m × 2");
    expect(costRows(change(paris, { distance_scale: 10 }))[0].detail).toBe(
      "30,410 × 2",
    );
  });
});

describe("the facts of a route", () => {
  it("compares it with each limit", () => {
    const plan = solved("custom-limit");
    const facts = limitFacts(plan.result.routes[0], plan, String);
    expect(facts.map(({ value }) => value)).toEqual(["12 of 20", "310 of 350"]);
    expect(facts[0].share).toBe(0.6);
  });

  it("splits its time without rest", () => {
    const plan = solved("driver-breaks");
    const facts = timeFacts(plan.result.routes[1], "minutes");
    expect(facts.map(({ label, value }) => `${label} ${value}`)).toEqual([
      "Driving 67 min",
      "At stops 240 min",
      "Breaks 30 min",
    ]);
    expect(facts.reduce((sum, { share }) => sum + (share ?? 0), 0)).toBeCloseTo(
      1,
    );
  });
});
