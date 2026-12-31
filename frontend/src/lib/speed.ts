/** Seconds per unit of the times in a configuration. */
const TIME_UNITS = { seconds: 1, minutes: 60, hours: 3600 } as const;

export type TimeUnit = keyof typeof TIME_UNITS;

export const TIME_UNIT_OPTIONS = Object.keys(TIME_UNITS) as TimeUnit[];

/** An average that allows for traffic. */
export const DEFAULT_SPEED_KMH = 35;

const FASTEST_KMH = 180;

const TIME_SYMBOLS: Record<TimeUnit, string> = {
  seconds: "s",
  minutes: "min",
  hours: "h",
};

/** A time in a result, with its unit if that is known. */
export const formatTime = (time: number, unit: TimeUnit | null): string =>
  unit ? `${time.toString()} ${TIME_SYMBOLS[unit]}` : time.toString();

const round = (value: number, digits: number) =>
  Number(value.toPrecision(digits));

/** The API's speed for real coordinates: meters per time unit. */
export const fromKmh = (kmh: number, unit: TimeUnit): number =>
  round((kmh * TIME_UNITS[unit]) / 3.6, 10);

/** The other way; the units are so far apart that only one gives a road speed. */
export const toKmh = (speed: number): { kmh: number; unit: TimeUnit } => {
  const inUnit = (unit: TimeUnit) => round((speed * 3.6) / TIME_UNITS[unit], 8);
  const unit =
    TIME_UNIT_OPTIONS.find((name) => inUnit(name) < FASTEST_KMH) ?? "hours";
  return { kmh: inUnit(unit), unit };
};
