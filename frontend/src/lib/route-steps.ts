interface TimedRoute {
  location_ids: number[];
  arrival_times?: number[] | null;
  breaks?: { start: number; duration: number }[];
}

export type RouteStep =
  | { kind: "stop"; id: number; time: number | null }
  | { kind: "break"; start: number; end: number };

/** A route's stops and breaks, in the order the driver gets to them. */
export const routeSteps = (route: TimedRoute): RouteStep[] => {
  const { location_ids: ids, arrival_times: times, breaks = [] } = route;
  return ids.flatMap((id, stop): RouteStep[] => {
    const time = times?.[stop] ?? null;
    const next = times?.[stop + 1];
    return [
      { kind: "stop", id, time },
      ...breaks
        .filter(
          ({ start }) =>
            time !== null &&
            next !== undefined &&
            start >= time &&
            start < next,
        )
        .map(({ start, duration }) => ({
          kind: "break" as const,
          start,
          end: start + duration,
        })),
    ];
  });
};
