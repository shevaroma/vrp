/** Seconds per unit of the times in a configuration. */
const TIME_UNITS = { seconds: 1, minutes: 60, hours: 3600 } as const;

export type TimeUnit = keyof typeof TIME_UNITS;

export const TIME_UNIT_OPTIONS = Object.keys(TIME_UNITS) as TimeUnit[];

/** An average that allows for traffic. */
export const DEFAULT_SPEED_KMH = 35;

// Outside of these, an average speed is unlikely.
const SLOWEST_KMH = 1;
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

/** The other way, so that `fromKmh` gives the same speed again. */
export const toKmh = (speed: number, unit: TimeUnit): number => {
  const kmh = (speed * 3.6) / TIME_UNITS[unit];
  const rounded = round(kmh, 8);
  return fromKmh(rounded, unit) === speed ? rounded : kmh;
};

/** How the form holds the travel speed of a plan with real coordinates. */
export interface TravelFields {
  /** In meters per time unit, only until the unit is known. */
  speed: number | null;
  speed_kmh: number | null;
  time_unit: TimeUnit | null;
}

export const toTravelFields = (
  speed: number | null,
  unit: TimeUnit | null,
): TravelFields =>
  speed !== null && unit !== null
    ? { speed: null, speed_kmh: toKmh(speed, unit), time_unit: unit }
    : { speed, speed_kmh: null, time_unit: unit };

/** A speed for people to read. */
export const formatSpeed = (speed: number) =>
  speed.toLocaleString("en-US", { maximumSignificantDigits: 4 });

/** A speed that was saved without its unit; sure of the unit only if no other one fits. */
export const readOldSpeed = (
  speed: number,
  source: "file" | "link",
): { fields: TravelFields; note: string } => {
  const readings = TIME_UNIT_OPTIONS.map((unit) => ({
    unit,
    kmh: toKmh(speed, unit),
  }));
  const likely = readings.filter(
    ({ kmh }) => kmh >= SLOWEST_KMH && kmh <= FASTEST_KMH,
  );
  const given = `The ${source} doesn't say which unit its times are in.`;
  if (likely.length === 1) {
    const [{ unit, kmh }] = likely;
    return {
      fields: toTravelFields(speed, unit),
      note: `${given} They are read as ${unit}, because its \`speed\` of ${formatSpeed(speed)} is then ${formatSpeed(kmh)} km/h, and no other unit gives a usual speed. Check “Times are in”.`,
    };
  }
  const options = (likely.length > 0 ? likely : readings).map(
    ({ unit, kmh }) => `${formatSpeed(kmh)} km/h with ${unit}`,
  );
  return {
    fields: toTravelFields(speed, null),
    note: `${given} Its \`speed\` of ${formatSpeed(speed)} could be ${options.slice(0, -1).join(", ")} or ${options[options.length - 1]}. Choose the unit under “Times are in”. The routes stay the same.`,
  };
};
