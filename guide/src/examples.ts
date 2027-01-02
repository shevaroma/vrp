import results from "../results.json";

import { locationLabel } from "../../frontend/src/lib/locations";

import type { Point } from "../../frontend/src/lib/route-plot";

export interface Example {
  locations: { id: number; name?: string; x?: number; y?: number }[];
  vehicles: { id: number }[];
  distance_metric?: "euclidean" | "haversine" | "roads" | "matrix";
}

interface Route {
  vehicle_id: number;
  vehicle_index: number;
  used: boolean;
  location_ids: number[];
  distance: number;
  arrival_times?: number[] | null;
  breaks?: { start: number; duration: number }[];
  overtime?: number | null;
  path?: Point[][] | null;
}

interface Result {
  total_distance: number;
  routes: Route[];
  dropped_location_ids: number[];
}

const files = import.meta.glob<string>("../examples/*.json", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** An example's file, its content, its solved routes and a way to name its locations. */
export const getExample = (name: string) => {
  const json = files[`../examples/${name}.json`];
  const result = (results as unknown as Record<string, Result | undefined>)[
    name
  ];
  if (!json || !result) {
    throw new Error(`No example or no solved result for "${name}"`);
  }
  const config = JSON.parse(json) as Example;
  const labels = new Map(config.locations.map((l) => [l.id, locationLabel(l)]));
  return {
    json,
    config,
    result,
    label: (id: number) => labels.get(id) ?? id.toString(),
  };
};
