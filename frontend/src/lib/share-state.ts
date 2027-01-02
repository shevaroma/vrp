import {
  zDistanceMetric,
  zFirstSolutionStrategy,
  zLocalSearchMetaheuristic,
  zTravelBy,
} from "@/api/schemas";
import { cloneEditorDefaults } from "@/lib/builder-defaults";
import { readOldSpeed, TIME_UNIT_OPTIONS, toTravelFields } from "@/lib/speed";

import type { BuilderEditors, BuilderFormValues } from "@/types/builder-models";

/** Hash key holding the compressed editor contents. */
export const EDITORS_HASH_KEY = "data";

type FieldKind = "text" | "number" | "boolean";

// Each form field shared via the query string; the param name is its dotted path.
const SHARED_FIELDS: {
  path: string;
  kind: FieldKind;
  options?: readonly string[];
  /** Empty differs from the default, so it is kept as an empty param. */
  clearable?: boolean;
}[] = [
  { path: "name", kind: "text" },
  { path: "description", kind: "text" },
  { path: "depot_id", kind: "number" },
  { path: "distance_metric", kind: "text", options: zDistanceMetric.options },
  { path: "distance_scale", kind: "number" },
  { path: "speed", kind: "number" },
  { path: "speed_kmh", kind: "number", clearable: true },
  {
    path: "time_unit",
    kind: "text",
    options: TIME_UNIT_OPTIONS,
    clearable: true,
  },
  { path: "travel_by", kind: "text", options: zTravelBy.options },
  { path: "constraints.capacity", kind: "boolean" },
  { path: "constraints.time_windows", kind: "boolean" },
  { path: "constraints.max_route_distance", kind: "number" },
  { path: "constraints.max_route_time", kind: "number" },
  { path: "constraints.last_in_first_out", kind: "boolean" },
  {
    path: "solver_options.first_solution_strategy",
    kind: "text",
    options: zFirstSolutionStrategy.options,
  },
  {
    path: "solver_options.local_search_metaheuristic",
    kind: "text",
    options: zLocalSearchMetaheuristic.options,
  },
  { path: "solver_options.time_limit_seconds", kind: "number" },
  { path: "solver_options.log_search", kind: "boolean" },
  { path: "allow_partial_solution", kind: "boolean" },
  { path: "objective_distance_weight", kind: "number" },
  { path: "objective_vehicles_weight", kind: "number" },
  { path: "objective_fixed_costs_weight", kind: "number" },
  { path: "objective_total_time_weight", kind: "number" },
  { path: "objective_tardiness_weight", kind: "number" },
  { path: "objective_resource_usage_weight", kind: "number" },
  { path: "objective_max_route_weight", kind: "number" },
];

const EDITOR_KEYS = Object.keys(
  cloneEditorDefaults(),
) as (keyof BuilderEditors)[];

type Tree = Record<string, unknown>;

const getPath = (source: unknown, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>(
      (node, key) =>
        typeof node === "object" && node !== null
          ? (node as Tree)[key]
          : undefined,
      source,
    );

const setPath = (target: Tree, path: string, value: unknown) => {
  const keys = path.split(".");
  const last = keys.pop();
  if (last === undefined) {
    return;
  }
  let node = target;
  for (const key of keys) {
    node = node[key] as Tree;
  }
  node[last] = value;
};

const hasKnownUnit = (values: BuilderFormValues) =>
  values.distance_metric === "haversine" && values.time_unit !== null;

/** Query params for every field that differs from its default. */
export const formValuesToParams = (
  values: BuilderFormValues,
  defaults: BuilderFormValues,
): URLSearchParams => {
  const params = new URLSearchParams();
  for (const { path, kind, clearable } of SHARED_FIELDS) {
    if (path === "speed" && hasKnownUnit(values)) {
      continue; // unused; older links have it, see paramsToFormValues
    }
    const value = getPath(values, path);
    const fallback = getPath(defaults, path);
    if (clearable && value === null) {
      params.set(path, "");
    } else if (kind === "text") {
      const text = typeof value === "string" ? value.trim() : "";
      const defaultText = typeof fallback === "string" ? fallback.trim() : "";
      if (text && text !== defaultText) {
        params.set(path, text);
      }
    } else if (kind === "number") {
      if (Number.isFinite(value) && value !== fallback) {
        params.set(path, String(value));
      }
    } else if (typeof value === "boolean" && value !== fallback) {
      params.set(path, String(value));
    }
  }
  return params;
};

/** Defaults overlaid with whatever valid fields the query string carries. */
export const paramsToFormValues = (
  params: URLSearchParams,
  defaults: BuilderFormValues,
): { values: BuilderFormValues; notes: string[] } => {
  const values = structuredClone(defaults);
  for (const { path, kind, options, clearable } of SHARED_FIELDS) {
    const raw = params.get(path);
    if (raw === null) {
      continue;
    }
    if (clearable && raw === "") {
      setPath(values, path, null);
    } else if (kind === "text") {
      if (!options || options.includes(raw)) {
        setPath(values, path, raw);
      }
    } else if (kind === "number") {
      const parsed = Number(raw);
      if (raw.trim() !== "" && Number.isFinite(parsed)) {
        setPath(values, path, parsed);
      }
    } else if (raw === "true" || raw === "false") {
      setPath(values, path, raw === "true");
    }
  }
  if (values.distance_metric !== "haversine" || values.speed === null) {
    return { values, notes: [] };
  }
  // An older link has the speed in meters per time unit, without the unit.
  if (!params.has("time_unit")) {
    const { fields, note } = readOldSpeed(values.speed, "link");
    return { values: { ...values, ...fields }, notes: [note] };
  }
  const fields = toTravelFields(values.speed, values.time_unit);
  return { values: { ...values, ...fields }, notes: [] };
};

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

const fromBase64Url = (text: string): Uint8Array<ArrayBuffer> => {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

const transform = async (
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(
    await new Response(
      new Response(bytes).body?.pipeThrough(stream),
    ).arrayBuffer(),
  );

/** Compressed, URL-safe encoding of the non-empty editors, or null if all are empty. */
export const encodeEditors = async (
  editors: BuilderEditors,
): Promise<string | null> => {
  const filled = Object.fromEntries(
    EDITOR_KEYS.filter((key) => editors[key].trim()).map((key) => [
      key,
      editors[key],
    ]),
  );
  if (Object.keys(filled).length === 0) {
    return null;
  }
  const json = new TextEncoder().encode(JSON.stringify(filled));
  return toBase64Url(
    await transform(json, new CompressionStream("deflate-raw")),
  );
};

/** Stands in the hash for editors that are too long for it. */
const LEFT_OUT_HASH = "#too-large";

// Chat and mail programs cut off long links; browsers stop at a million or more.
const LONG_LINK = 8_000;
const LONGEST_LINK = 1_000_000;

/** Whether a link holds the plan, and whether it is likely to arrive whole. */
export type LinkSize = "short" | "long" | "too long";

/** The part of a link that holds the editors. */
export const buildHash = async (
  editors: BuilderEditors,
): Promise<{ hash: string; size: LinkSize }> => {
  const encoded = await encodeEditors(editors);
  if (!encoded) {
    return { hash: "", size: "short" };
  }
  if (encoded.length > LONGEST_LINK) {
    return { hash: LEFT_OUT_HASH, size: "too long" };
  }
  return {
    hash: `#${EDITORS_HASH_KEY}=${encoded}`,
    size: encoded.length > LONG_LINK ? "long" : "short",
  };
};

/** The encoded editors in a link, null without any. Throws if the link was cut off there. */
export const readHash = (
  hash: string,
): { encoded: string | null; isLeftOut: boolean } => {
  const encoded = new URLSearchParams(hash.slice(1)).get(EDITORS_HASH_KEY);
  if (!encoded && hash.length > 1 && `#${EDITORS_HASH_KEY}=`.startsWith(hash)) {
    throw new Error("The link ends before its data.");
  }
  return { encoded, isLeftOut: hash === LEFT_OUT_HASH };
};

/** Inverse of encodeEditors; ignores unknown keys. Throws on corrupt input. */
export const decodeEditors = async (
  encoded: string,
): Promise<Partial<BuilderEditors>> => {
  const bytes = await transform(
    fromBase64Url(encoded),
    new DecompressionStream("deflate-raw"),
  );
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Shared editor data is not an object");
  }
  const result: Partial<BuilderEditors> = {};
  for (const key of EDITOR_KEYS) {
    const value = (parsed as Tree)[key];
    if (typeof value === "string") {
      result[key] = value;
    }
  }
  if (Object.keys(result).length === 0) {
    throw new Error("The link has no data for the editors.");
  }
  return result;
};
