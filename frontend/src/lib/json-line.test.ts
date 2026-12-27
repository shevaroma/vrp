import { describe, expect, it } from "vitest";

import { lineAtPath } from "@/lib/json-line";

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

describe("lineAtPath", () => {
  it.each([
    [[], 2],
    [[0, "note"], 3],
    [[1], 4],
    [[1, "id"], 5],
    [[1, "time_window", 1], 8],
  ])("finds %j on line %i", (path, line) => {
    expect(lineAtPath(TEXT, path)).toBe(line);
  });

  it("falls back to the closest parent of a missing key", () => {
    expect(lineAtPath(TEXT, [1, "x"])).toBe(4);
  });
});
