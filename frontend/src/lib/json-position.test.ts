import { describe, expect, it } from "vitest";

import { lineAt, rangeAtPath } from "@/lib/json-position";

const TEXT = `
[
  { "id": 0, "tags": [], "note": "a, {b: [\\"c\\"" },
  {
    "id": 1,
    "time_window": [
      0,
      "late"
    ]
  }
]`;

describe("rangeAtPath", () => {
  it.each([
    [[0, "note"], 3, '"a, {b: [\\"c\\""'],
    [[1, "id"], 5, "1"],
    [[1, "time_window", 1], 8, '"late"'],
  ])("finds the value at %j", (path, line, value) => {
    const { start, end } = rangeAtPath(TEXT, path);
    expect(lineAt(TEXT, start)).toBe(line);
    expect(TEXT.slice(start, end)).toBe(value);
  });

  it.each([
    [[], 2],
    [[1], 4],
    [[1, "time_window"], 6],
    [[1, "missing"], 4],
    [[7], 2],
  ])(
    "points to the start of a list, an item or the parent at %j",
    (path, line) => {
      const { start, end } = rangeAtPath(TEXT, path);
      expect(lineAt(TEXT, start)).toBe(line);
      expect(end).toBe(start);
    },
  );
});
