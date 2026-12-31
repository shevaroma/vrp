import type { DistanceMetric } from "@/api/schemas";

/** A real distance: meters below 1 km, kilometers from there. */
export const formatMeters = (value: number): string => {
  const meters = Math.round(value);
  if (meters < 1000) {
    return `${meters.toString()} m`;
  }
  const km = meters / 1000;
  const maximumFractionDigits = km < 10 ? 2 : 1;
  return `${km.toLocaleString("en-US", { maximumFractionDigits })} km`;
};

/** Only real coordinates have a known unit. */
export const isInMeters = (metric: DistanceMetric): boolean =>
  metric === "haversine" || metric === "roads";
