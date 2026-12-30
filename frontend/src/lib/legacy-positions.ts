import { toEditorText } from "@/lib/editor-text";

import type { BuilderEditors } from "@/types/builder-models";

type Fields = Record<string, unknown>;

/** Fields that held a position in `locations` before they held an id. */
const RENAMED: Record<string, Record<string, string>> = {
  vehicles: { start_index: "start_id", end_index: "end_id" },
  pickups_deliveries: { pickup: "pickup_id", delivery: "delivery_id" },
  penalties: { node: "location_id" },
};

const isObject = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const idAt = (locations: unknown, position: unknown): unknown => {
  if (position === null) {
    return null;
  }
  const location: unknown =
    Array.isArray(locations) && typeof position === "number"
      ? locations[position]
      : undefined;
  return isObject(location) ? location.id : undefined;
};

/** A position without a location keeps its old field, so validation reports it. */
const upgradeFields = (
  fields: Fields,
  renamed: Record<string, string>,
  locations: unknown,
): Fields =>
  Object.fromEntries(
    Object.entries(fields).map(([key, value]) => {
      const id = Object.hasOwn(renamed, key)
        ? idAt(locations, value)
        : undefined;
      return id === undefined ? [key, value] : [renamed[key], id];
    }),
  );

/** Turns the positions in an older request file into location ids. */
export const upgradeConfig = (config: unknown): unknown => {
  if (!isObject(config)) {
    return config;
  }
  const { locations } = config;
  const upgraded = upgradeFields(
    config,
    { depot_index: "depot_id" },
    locations,
  );
  for (const [list, renamed] of Object.entries(RENAMED)) {
    const entries = upgraded[list];
    if (Array.isArray(entries)) {
      upgraded[list] = entries.map((entry: unknown) =>
        isObject(entry) ? upgradeFields(entry, renamed, locations) : entry,
      );
    }
  }
  return upgraded;
};

const parse = (text = ""): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const REFERENCING = {
  vehicles: "vehicles",
  pickupsDeliveries: "pickups_deliveries",
  penalties: "penalties",
} as const satisfies Partial<Record<keyof BuilderEditors, string>>;

/** `upgradeConfig` for a shared link; rewrites only the editors that held positions. */
export const upgradeSharedLink = (
  editors: Partial<BuilderEditors>,
  depotIndex: string | null,
): { editors: Partial<BuilderEditors>; depotId: number | null } => {
  const locations = parse(editors.locations);
  const upgradedEditors = { ...editors };
  for (const [key, list] of Object.entries(REFERENCING)) {
    const editor = key as keyof typeof REFERENCING;
    const entries = parse(editors[editor]);
    const upgraded = upgradeConfig({ locations, [list]: entries }) as Fields;
    if (JSON.stringify(upgraded[list]) !== JSON.stringify(entries)) {
      upgradedEditors[editor] = toEditorText(upgraded[list] as object);
    }
  }
  const depotId = depotIndex ? idAt(locations, Number(depotIndex)) : null;
  return {
    editors: upgradedEditors,
    depotId: typeof depotId === "number" ? depotId : null,
  };
};
