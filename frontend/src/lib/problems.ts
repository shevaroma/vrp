import { z } from "zod";

import { editorLabels } from "@/lib/builder-constants";
import { lineAt, rangeAtPath } from "@/lib/json-position";
import { findSyntaxMistake } from "@/lib/json-syntax";

import type { Rejection } from "@/lib/api-errors";
import type {
  BuilderEditors,
  EditorKey,
  FormField,
  Mistake,
  Place,
  Problem,
} from "@/types/builder-models";

const MAX_LISTED = 5;

const EXPECTED: Partial<Record<string, string>> = {
  number: "a number",
  int: "a whole number",
  string: "text in double quotes",
  boolean: "`true` or `false`",
  array: "a list in square brackets",
  tuple: "a list in square brackets",
  object: "fields in curly brackets",
  record: "fields in curly brackets",
};

const MAX_SHOWN = 30;

const describeValue = (value: unknown): string => {
  if (Array.isArray(value)) {
    return "a list";
  }
  if (typeof value === "object" && value !== null) {
    return "fields in curly brackets";
  }
  const text = JSON.stringify(value);
  return `\`${text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}…` : text}\``;
};

const count = (values: number | bigint) =>
  `${values.toString()} ${Number(values) === 1 ? "value" : "values"}`;

const describeIssue = (
  issue: z.core.$ZodIssue,
  subject: string,
  value: unknown,
): string => {
  if (issue.code === "invalid_type") {
    return value === undefined
      ? `${subject} is missing.`
      : `${subject} must be ${EXPECTED[issue.expected] ?? issue.expected}, not ${describeValue(value)}.`;
  }
  if (issue.code === "too_small" || issue.code === "too_big") {
    const isSmall = issue.code === "too_small";
    const limit = isSmall ? issue.minimum : issue.maximum;
    if (Array.isArray(value)) {
      if (isSmall && value.length === 0) {
        return `${subject} cannot be empty.`;
      }
      const needs = isSmall ? "needs at least" : "cannot have more than";
      return `${subject} ${needs} ${count(limit)}, got ${value.length.toString()}.`;
    }
    const rule = issue.inclusive
      ? limit === 0
        ? "cannot be negative"
        : `cannot be ${isSmall ? "below" : "above"} ${limit.toString()}`
      : `must be ${isSmall ? "above" : "below"} ${limit.toString()}`;
    return `${subject} ${rule}, got ${describeValue(value)}.`;
  }
  if (issue.code === "invalid_value") {
    const options = issue.values.map((option) => `\`${String(option)}\``);
    return `${subject} must be one of ${options.join(", ")}, not ${describeValue(value)}.`;
  }
  return `${issue.message}.`.replace(/\.\.$/, ".");
};

export const valueAt = (
  value: unknown,
  path: readonly PropertyKey[],
): unknown =>
  path.reduce<unknown>(
    (parent, key) =>
      typeof parent === "object" && parent !== null
        ? (parent as Record<PropertyKey, unknown>)[key]
        : undefined,
    value,
  );

/** A value's name; in an editor, the line already tells which item it belongs to. */
const nameOf = (path: readonly PropertyKey[], inEditor: boolean): string => {
  const isItem = inEditor && typeof path[0] === "number";
  const name = z.core.toDotPath(isItem ? path.slice(1) : path);
  return !name || name.startsWith("[") ? "This" : `\`${name}\``;
};

interface Found {
  mistakes: Mistake[];
  /** How many more there are. */
  hidden: number;
}

/** The mistakes that made parsing `text` fail with `error`. */
export const findMistakes = (
  error: unknown,
  text: string,
  inEditor = true,
): Found => {
  const locate = ({ message, start, end }: Omit<Mistake, "line">): Mistake => ({
    message,
    start,
    end,
    line: lineAt(text, start),
  });
  if (!(error instanceof z.ZodError)) {
    const { message } = error as Error;
    const mistake = findSyntaxMistake(text) ?? { message, start: 0, end: 0 };
    return { mistakes: [locate(mistake)], hidden: 0 };
  }

  const data = JSON.parse(text) as unknown;
  const issues = new Map<string, { path: PropertyKey[]; message: string }>();
  for (const issue of error.issues) {
    const found =
      issue.code === "unrecognized_keys"
        ? issue.keys.map((key) => ({
            path: [...issue.path, key],
            message: `There is no field \`${key}\`.`,
          }))
        : [
            {
              path: issue.path,
              message: describeIssue(
                issue,
                nameOf(issue.path, inEditor),
                valueAt(data, issue.path),
              ),
            },
          ];
    for (const entry of found) {
      const key = JSON.stringify(entry.path);
      if (!issues.has(key)) {
        issues.set(key, entry);
      }
    }
  }
  const mistakes = [...issues.values()]
    .slice(0, MAX_LISTED)
    .map(({ path, message }) =>
      locate({ message, ...rangeAtPath(text, path) }),
    );
  return { mistakes, hidden: issues.size - mistakes.length };
};

/** The mistakes as text, for data that isn't in an editor. */
export const listMistakes = ({ mistakes, hidden }: Found): string =>
  [
    ...mistakes.map(
      ({ line, message }) => `Line ${line.toString()}: ${message}`,
    ),
    ...(hidden > 0 ? [`And ${hidden.toString()} more.`] : []),
  ].join("\n");

/** One sentence that also says where the mistake is. */
export const summarize = ({ place, message, mistakes, hidden }: Problem) => {
  const first = mistakes.at(0);
  if (!first || place === null || !isEditor(place)) {
    return message;
  }
  const more = mistakes.length - 1 + hidden;
  return `${editorLabels[place]}, line ${first.line.toString()}: ${first.message}${more > 0 ? ` And ${more.toString()} more.` : ""}`;
};

export const isEditor = (place: Place): place is EditorKey =>
  place in editorLabels;

const EDITORS: Partial<Record<string, EditorKey>> = {
  locations: "locations",
  vehicles: "vehicles",
  distance_matrix: "distanceMatrix",
  pickups_deliveries: "pickupsDeliveries",
  keep_apart: "keepApart",
  penalties: "penalties",
  resources: "resources",
  time_matrix: "timeMatrix",
};

/** The form's fields, by the part of the request they fill. */
const FIELDS: Partial<Record<string, FormField>> = {
  depot_id: "depot_id",
  distance_metric: "distance_metric",
  distance_scale: "distance_scale",
  speed: "speed",
  road_options: "time_unit",
};

/** Finds what the backend rejected in the form. */
export const locateRejection = (
  { path, message }: Rejection,
  editors: BuilderEditors,
  metric: string,
): Problem => {
  const [part, ...rest] = path;
  const editor = EDITORS[part];
  if (editor) {
    const text = editors[editor];
    const { start, end } = rangeAtPath(text, rest);
    const mistake = { message, start, end, line: lineAt(text, start) };
    return { place: editor, message, mistakes: [mistake], hidden: 0 };
  }
  const field = FIELDS[part] ?? null;
  const place =
    field === "speed" && metric === "haversine" ? "speed_kmh" : field;
  return { place, message, mistakes: [], hidden: 0 };
};

const MARGIN = 24;

/** Brings a mistake into view in its editor, if it isn't. */
export const scrollToMistake = (
  editor: HTMLTextAreaElement,
  { line, start }: Mistake,
) => {
  const height = parseFloat(getComputedStyle(editor).lineHeight);
  const top = (line - 1) * height;
  if (
    top < editor.scrollTop ||
    top + 2 * height > editor.scrollTop + editor.clientHeight
  ) {
    editor.scrollTop = top - editor.clientHeight / 2 + height;
  }

  const mark = editor.parentElement?.querySelector<HTMLElement>(
    `mark[data-start="${start.toString()}"]`,
  );
  if (!mark) {
    return;
  }
  const left = mark.offsetLeft;
  const right = left + Math.min(mark.offsetWidth, editor.clientWidth / 2);
  if (left < editor.scrollLeft) {
    editor.scrollLeft = left - MARGIN;
  } else if (right + 2 * MARGIN > editor.scrollLeft + editor.clientWidth) {
    editor.scrollLeft = right + 2 * MARGIN - editor.clientWidth;
  }
};

/** Goes to a field of the form or, in an editor, to the mistake. */
export const show = (place: Place, mistake?: Mistake) => {
  const element = document.getElementById(place);
  if (element instanceof HTMLTextAreaElement && mistake) {
    element.setSelectionRange(mistake.start, mistake.end);
    scrollToMistake(element, mistake);
  }
  element?.focus({ preventScroll: true });
  element?.scrollIntoView({ block: "center" });
};
