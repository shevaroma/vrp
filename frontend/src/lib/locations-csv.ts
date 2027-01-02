import { zLocation, zLocations } from "@/api/schemas";
import { parseCsv } from "@/lib/csv";
import { toEditorText } from "@/lib/editor-text";
import { locationLabel } from "@/lib/locations";
import { findMistakes } from "@/lib/problems";

import type { DistanceMetric, Location } from "@/api/schemas";
import type { CsvRow } from "@/lib/csv";
import type { BuilderEditors, BuilderFormValues } from "@/types/builder-models";

/** The headers that fill a field, the best one first, without spaces and capitals. */
const HEADERS = {
  id: ["id", "locationid", "stopid", "customerid", "number", "no"],
  name: ["name", "location", "stop", "customer", "title", "label", "address"],
  x: ["longitude", "lon", "lng", "long", "x"],
  y: ["latitude", "lat", "y"],
  demand: ["demand", "quantity", "qty", "amount", "load"],
  service_time: ["servicetime", "serviceduration", "service", "duration"],
} as const;

type CsvField = keyof typeof HEADERS;
const FIELDS = Object.keys(HEADERS) as CsvField[];

const MAX_LISTED = 5;

export const isCsvFile = ({ name }: File) => /\.(csv|tsv)$/i.test(name);

/** What a file with locations would bring into the plan. */
export interface CsvLocations {
  locations: Location[];
  /** The header that each field was read from. */
  columns: Partial<Record<CsvField, string>>;
  ignored: string[];
  /** The coordinates are degrees of longitude and latitude. */
  onEarth: boolean;
  /** Full sentences that name the row; the file can't be imported with any. */
  mistakes: string[];
  /** How many more there are. */
  hidden: number;
}

const normalize = (header: string) =>
  header.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

const findColumns = (headers: string[]) => {
  const names = headers.map(normalize);
  const columns = new Map<CsvField, number>();
  for (const field of FIELDS) {
    const index = HEADERS[field]
      .map((header) => names.indexOf(header))
      .find((position) => position >= 0);
    if (index !== undefined) {
      columns.set(field, index);
    }
  }
  // Both coordinates come from the same pair.
  const isMixed =
    (columns.get("x") === names.indexOf("x")) !==
    (columns.get("y") === names.indexOf("y"));
  if (isMixed && names.includes("x") && names.includes("y")) {
    columns.set("x", names.indexOf("x")).set("y", names.indexOf("y"));
  }
  return columns;
};

/** A number if the cell looks like one, otherwise its text, for the message about it. */
const readNumber = (cell: string, hasDecimalCommas: boolean) => {
  const text = hasDecimalCommas
    ? cell.replace(/^([+-]?\d+),(\d+)$/, "$1.$2")
    : cell;
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text)
    ? Number(text)
    : cell;
};

const checkRange = ({ x, y }: Location): string[] => {
  const ranges: [string, number | null | undefined, number][] = [
    ["longitude", x, 180],
    ["latitude", y, 90],
  ];
  return ranges
    .filter(([, value, limit]) => value != null && Math.abs(value) > limit)
    .map(
      ([name, value, limit]) =>
        `The ${name} must be between -${limit.toString()} and ${limit.toString()}, not ${String(value)}. Are longitude and latitude swapped?`,
    );
};

/** Reads the locations in a CSV file. Throws if it isn't a table with coordinates. */
export const parseLocationsCsv = (
  text: string,
  metric: DistanceMetric,
): CsvLocations => {
  const { rows, delimiter } = parseCsv(text);
  if (rows.length < 2) {
    throw new Error(
      "The file needs a row with the names of the columns, and a row for each location below it.",
    );
  }
  const [{ cells: headers }, ...entries] = rows;
  const columns = findColumns(headers);
  const missing = (["x", "y"] as const).filter((field) => !columns.has(field));
  if (missing.length > 0 && metric !== "matrix") {
    const names = { x: "`longitude` (or `x`)", y: "`latitude` (or `y`)" };
    throw new Error(
      `The first row must name the columns. There is none for ${missing.map((field) => names[field]).join(" or ")}.`,
    );
  }
  const headerOf = (field: CsvField) => headers[columns.get(field) ?? -1];
  const isDegrees = (["x", "y"] as const).some(
    (field) => columns.has(field) && normalize(headerOf(field)) !== field,
  );
  const onEarth = isDegrees || metric === "haversine" || metric === "roads";

  const mistakes: string[] = [];
  const rowOfId = new Map<number, number>();
  /** With the name of the column instead of the field. */
  const describe = (message: string) => {
    const named = FIELDS.reduce(
      (result, field) =>
        result.replace(`\`${field}\``, `\`${headerOf(field)}\``),
      message,
    );
    return message.startsWith("`id` must be")
      ? `${named} If these aren't whole numbers, call the column \`name\`, and the rows are numbered.`
      : named;
  };
  const readRow = ({ number, cells }: CsvRow, index: number): Location => {
    const report = (message: string) => {
      mistakes.push(`Row ${number.toString()}: ${message}`);
    };
    if (cells.slice(headers.length).some(Boolean)) {
      report(
        `There are more cells than columns. Put text that contains \`${delimiter}\` in double quotes.`,
      );
    }
    const values: Record<string, unknown> = { id: index + 1 };
    for (const [field, column] of columns) {
      const cell = cells[column] ?? "";
      if (cell) {
        values[field] =
          field === "name" ? cell : readNumber(cell, delimiter !== ",");
      } else if (field === "id") {
        values.id = undefined;
      } else if (field === "x" || field === "y") {
        report(`\`${headers[column]}\` is empty.`);
      }
    }
    const { error } = zLocation.safeParse(values);
    if (error) {
      const found = findMistakes(error, JSON.stringify(values), false);
      found.mistakes.forEach(({ message }) => {
        report(describe(message));
      });
    }
    const location = values as Location;
    if (onEarth && !error) {
      checkRange(location).forEach(report);
    }
    const { id } = values;
    const before = typeof id === "number" ? rowOfId.get(id) : undefined;
    if (typeof id === "number" && before !== undefined) {
      report(
        `The \`${headerOf("id")}\` ${id.toString()} is already in row ${before.toString()}.`,
      );
    } else if (typeof id === "number") {
      rowOfId.set(id, number);
    }
    return location;
  };
  const locations = entries.map(readRow);
  const isTooLong = zLocations.safeParse(locations).error?.issues[0]?.code;
  if (mistakes.length === 0 && isTooLong === "too_big") {
    mistakes.push(
      `The file has ${locations.length.toLocaleString("en-US")} locations, more than a plan can have.`,
    );
  }
  const used = new Set(columns.values());
  return {
    locations,
    columns: Object.fromEntries(
      [...columns].map(([field, column]) => [field, headers[column]]),
    ),
    ignored: headers.filter((header, column) => header && !used.has(column)),
    onEarth,
    mistakes: mistakes.slice(0, MAX_LISTED),
    hidden: Math.max(0, mistakes.length - MAX_LISTED),
  };
};

interface Plan {
  values: BuilderFormValues;
  editors: BuilderEditors;
}

/** The plan with the imported locations, and what else that changes, in full sentences. */
export const withLocations = (
  { locations, columns, onEarth }: CsvLocations,
  { values, editors }: Plan,
): { plan: Plan; changes: string[] } => {
  const { depot_id, distance_metric, time_unit } = values;
  // A table of distances stays in use, whatever the coordinates are.
  const switchesMetric =
    onEarth && !["haversine", "roads", "matrix"].includes(distance_metric);
  const keepsDepot = locations.some(({ id }) => id === depot_id);
  const needsVehicle = ["", "[]"].includes(editors.vehicles.trim());
  const changes: [boolean, string][] = [
    [
      locations.some(({ name }) => name?.includes("\uFFFD")),
      "Some letters in the names can't be read. To keep them, save the file as CSV UTF-8 and import it again.",
    ],
    [
      columns.id === undefined,
      "No column is called `id`, so the locations are numbered from 1.",
    ],
    [
      switchesMetric,
      "The coordinates are longitudes and latitudes, so “Distance metric” changes to Haversine: straight lines between real places.",
    ],
    [
      columns.service_time !== undefined && onEarth && time_unit !== null,
      `\`${columns.service_time ?? ""}\` is read in ${time_unit ?? ""}. You can change that under “Times are in”.`,
    ],
    [
      !keepsDepot,
      `Vehicles start and end at ${locationLabel(locations[0])}, the first location, unless you choose another depot.`,
    ],
    [needsVehicle, "A vehicle is added, so that you can solve right away."],
  ];
  return {
    plan: {
      values: {
        ...values,
        depot_id: keepsDepot ? depot_id : null,
        distance_metric: switchesMetric ? "haversine" : distance_metric,
      },
      editors: {
        ...editors,
        locations: toEditorText(locations),
        vehicles: needsVehicle ? toEditorText([{ id: 1 }]) : editors.vehicles,
      },
    },
    changes: changes.filter(([applies]) => applies).map(([, text]) => text),
  };
};
